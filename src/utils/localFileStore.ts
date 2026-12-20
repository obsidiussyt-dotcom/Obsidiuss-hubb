import { StoredFileItem } from '../types';
import { computeFileHashes } from './hashUtils';
import { ensureSupabaseClient } from './supabaseClient';

const SUPABASE_BUCKET = 'obsidiuss-files';

export interface UploadProgressInfo {
  percent: number;
  transferredBytes: number;
  totalBytes: number;
  stage: 'compressing' | 'uploading' | 'saving';
}

export interface UploadFileOptions {
  onProgress?: (info: UploadProgressInfo) => void;
  signal?: AbortSignal;
  allowDataUrlFallback?: boolean;
  authHeaders?: Record<string, string>;
}

const IDB_NAME = 'obsidiuss_file_vault';
const IDB_STORE = 'files';

function openVaultDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
  });
}

async function saveBlobToIndexedDB(
  file: File,
  folder: string,
  hashes?: { sha256: string; md5: string }
): Promise<StoredFileItem> {
  const db = await openVaultDB();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_') || 'file.bin';
  const storedName = `${Date.now()}_${safeName}`;
  const id = `${folder}/${storedName}`;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

  const record = {
    id,
    name: storedName,
    originalName: file.name,
    folder,
    size: file.size,
    type: file.type || 'application/octet-stream',
    dataUrl,
    sha256: hashes?.sha256,
    md5: hashes?.md5,
    createdAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
  });

  return {
    name: storedName,
    originalName: file.name,
    folder,
    url: dataUrl,
    size: file.size,
    sha256: hashes?.sha256,
    md5: hashes?.md5,
    createdAt: record.createdAt,
    source: 'browser',
  };
}

export async function listBrowserStoredFiles(): Promise<StoredFileItem[]> {
  try {
    const db = await openVaultDB();
    return await new Promise<StoredFileItem[]>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        resolve(
          rows.map((r: any) => ({
            name: String(r.name),
            originalName: String(r.originalName || r.name),
            folder: String(r.folder || 'vault'),
            url: String(r.dataUrl || ''),
            size: Number(r.size || 0),
            sha256: r.sha256,
            md5: r.md5,
            createdAt: String(r.createdAt || new Date().toISOString()),
            source: 'browser' as const,
          }))
        );
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteBrowserStoredFile(folder: string, name: string): Promise<void> {
  try {
    const db = await openVaultDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(`${folder}/${name}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return file;
  }
  if (file.size <= 350 * 1024) return file;

  return new Promise<File>((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1280;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
          } else {
            const base = file.name.replace(/\.[^.]+$/, '');
            resolve(new File([blob], `${base}.webp`, { type: 'image/webp' }));
          }
        },
        'image/webp',
        0.84
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export async function uploadFileToLocalStorage(
  rawFile: File,
  folder: 'resources' | 'images' | 'reels' | 'vault' | string = 'vault',
  options?: UploadFileOptions
): Promise<StoredFileItem> {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw new DOMException('Upload aborted', 'AbortError');
  }

  let fileToUpload = rawFile;
  if (rawFile.type.startsWith('image/')) {
    options?.onProgress?.({
      percent: 5,
      transferredBytes: 0,
      totalBytes: rawFile.size,
      stage: 'compressing',
    });
    fileToUpload = await compressImageIfNeeded(rawFile);
  }

  try {
    const uploaded = await new Promise<StoredFileItem>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/files/upload');
      xhr.setRequestHeader('x-folder', folder);
      xhr.setRequestHeader('x-file-name', encodeURIComponent(fileToUpload.name));
      xhr.setRequestHeader('Content-Type', fileToUpload.type || 'application/octet-stream');
      xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
      if (options?.authHeaders) {
        for (const [k, v] of Object.entries(options.authHeaders)) {
          if (v && k.toLowerCase() !== 'content-type' && k.toLowerCase() !== 'x-requested-with') {
            xhr.setRequestHeader(k, v);
          }
        }
      }

      const abortHandler = () => xhr.abort();
      signal?.addEventListener('abort', abortHandler);

      xhr.upload.onprogress = (ev) => {
        const total = ev.total || fileToUpload.size || 1;
        const pct = Math.min(99, Math.max(5, Math.round((ev.loaded / total) * 100)));
        options?.onProgress?.({
          percent: pct,
          transferredBytes: ev.loaded,
          totalBytes: total,
          stage: 'uploading',
        });
      };

      xhr.onload = () => {
        signal?.removeEventListener('abort', abortHandler);
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (parsed?.ok && parsed.file) {
              options?.onProgress?.({
                percent: 100,
                transferredBytes: fileToUpload.size,
                totalBytes: fileToUpload.size,
                stage: 'saving',
              });
              resolve(parsed.file as StoredFileItem);
              return;
            }
          } catch {
            // fall through
          }
        }
        let serverMessage = `Upload failed (${xhr.status})`;
        try {
          const parsedErr = JSON.parse(xhr.responseText);
          if (typeof parsedErr?.message === 'string' && parsedErr.message.trim()) {
            serverMessage = parsedErr.message.trim();
          }
        } catch {
          // ignore non-JSON body
        }
        const uploadErr = new Error(serverMessage) as Error & { noFallback?: boolean };
        if (xhr.status === 401 || xhr.status === 403 || xhr.status === 413 || xhr.status === 400) {
          uploadErr.noFallback = true;
        }
        reject(uploadErr);
      };

      xhr.onabort = () => {
        signal?.removeEventListener('abort', abortHandler);
        reject(new DOMException('Upload aborted', 'AbortError'));
      };

      xhr.onerror = () => {
        signal?.removeEventListener('abort', abortHandler);
        reject(new Error('Local file server unreachable'));
      };

      xhr.send(fileToUpload);
    });

    return uploaded;
  } catch (err: any) {
    if (err?.name === 'AbortError' || err?.noFallback) throw err;

    // Fallback when Express /api/files/upload is unreachable (e.g., static deploy): upload directly to Supabase Storage
    const client = await ensureSupabaseClient();
    if (!client) {
      throw new Error('Unable to reach server or Supabase Storage. Please check your connection.');
    }

    const { data: authData, error: authErr } = await client.auth.getUser();
    if (authErr || !authData?.user) {
      throw new Error('Sign in required to upload files directly to Supabase Storage.');
    }

    const safeName = fileToUpload.name.replace(/[^a-zA-Z0-9._-]+/g, '_') || 'file.bin';
    const storedName = `${Date.now()}_${safeName}`;
    const storagePath = `${folder}/${storedName}`;

    const { error: upErr } = await client.storage
      .from(SUPABASE_BUCKET)
      .upload(storagePath, fileToUpload, {
        contentType: fileToUpload.type || 'application/octet-stream',
        upsert: false,
      });
    if (upErr) {
      throw new Error(`Supabase Storage upload failed: ${upErr.message}`);
    }

    const { data: pubData } = client.storage.from(SUPABASE_BUCKET).getPublicUrl(storagePath);
    if (!pubData?.publicUrl) {
      throw new Error('File uploaded to Supabase Storage, but public URL could not be generated.');
    }

    let hashes: { sha256: string; md5: string } | undefined;
    try {
      hashes = await computeFileHashes(fileToUpload);
    } catch {
      // non-fatal
    }

    const createdAt = new Date().toISOString();
    try {
      await client.from('hub_files').upsert(
        {
          folder,
          file_name: storedName,
          original_name: fileToUpload.name,
          storage_path: storagePath,
          public_url: pubData.publicUrl,
          size_bytes: fileToUpload.size,
          sha256: hashes?.sha256 || null,
          md5: hashes?.md5 || null,
          mime_type: fileToUpload.type || 'application/octet-stream',
          created_at: createdAt,
        },
        { onConflict: 'storage_path' }
      );
    } catch {
      // metadata row optional if RLS restricts non-admin folders
    }

    options?.onProgress?.({
      percent: 100,
      transferredBytes: fileToUpload.size,
      totalBytes: fileToUpload.size,
      stage: 'saving',
    });

    return {
      name: storedName,
      originalName: fileToUpload.name,
      folder,
      url: pubData.publicUrl,
      size: fileToUpload.size,
      sha256: hashes?.sha256,
      md5: hashes?.md5,
      createdAt,
      source: 'disk',
      storageBackend: 'supabase',
    };
  }
}

export async function saveFileToDeviceFolder(
  sourceUrl: string,
  suggestedName: string
): Promise<'picker' | 'download'> {
  const cleanName = suggestedName.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'download.bin';
  const fetchUrl =
    sourceUrl.startsWith('/files/') && !sourceUrl.includes('download=')
      ? `${sourceUrl}?download=1`
      : sourceUrl;

  const picker = (window as unknown as {
    showSaveFilePicker?: (opts: { suggestedName?: string }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  }).showSaveFilePicker;

  if (typeof picker === 'function') {
    try {
      const response = await fetch(fetchUrl);
      if (response.ok) {
        const blob = await response.blob();
        const fileHandle = await picker({ suggestedName: cleanName });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return 'picker';
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw err;
      }
      // Fall back to standard browser download if CORS blocks fetch on external domain
    }
  }

  const link = document.createElement('a');
  link.href = fetchUrl;
  link.download = cleanName;
  if (!fetchUrl.startsWith('/') && !fetchUrl.startsWith('data:') && !fetchUrl.startsWith('blob:')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return 'download';
}

export async function exportJsonBackupToFolder(
  payload: unknown,
  suggestedName: string
): Promise<'picker' | 'download'> {
  const text = JSON.stringify(payload, null, 2);
  const blob = new Blob([text], { type: 'application/json' });

  const picker = (window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName?: string;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  }).showSaveFilePicker;

  if (typeof picker === 'function') {
    try {
      const handle = await picker({
        suggestedName,
        types: [{ description: 'JSON Backup', accept: { 'application/json': ['.json'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'picker';
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return 'download';
}
