export interface DotNetPESection {
  name: string;
  virtualAddress: number;
  virtualSize: number;
  rawSize: number;
  rawOffset: number;
}

export interface DotNetClassFile {
  path: string;
  source: string;
  methodsCount: number;
}

export interface DotNetDecompileResult {
  classes: DotNetClassFile[];
  metadataStrings: string[];
  pinvokeImports: string[];
  assemblyName?: string;
}

function rvaToOffset(rva: number, sections: DotNetPESection[]): number {
  for (const s of sections) {
    const span = Math.max(s.virtualSize, s.rawSize);
    if (rva >= s.virtualAddress && rva < s.virtualAddress + span) {
      const off = s.rawOffset + (rva - s.virtualAddress);
      return off >= 0 ? off : -1;
    }
  }
  return -1;
}

function readCompressedUint(bytes: Uint8Array, pos: number): { val: number; nextPos: number } {
  if (pos >= bytes.length) return { val: 0, nextPos: pos };
  const b0 = bytes[pos++];
  if ((b0 & 0x80) === 0) return { val: b0, nextPos: pos };
  if ((b0 & 0xc0) === 0x80 && pos < bytes.length) {
    return { val: ((b0 & 0x3f) << 8) | bytes[pos], nextPos: pos + 1 };
  }
  if ((b0 & 0xe0) === 0xc0 && pos + 2 < bytes.length) {
    return {
      val: ((b0 & 0x1f) << 24) | (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2],
      nextPos: pos + 3,
    };
  }
  return { val: 0, nextPos: pos };
}

function readUtf8Z(bytes: Uint8Array, start: number, limitEnd: number, decoder: TextDecoder): string {
  if (start <= 0 || start >= limitEnd) return '';
  let end = start;
  while (end < limitEnd && bytes[end] !== 0 && end - start < 512) end++;
  return decoder.decode(bytes.subarray(start, end));
}

function formatCSharpModifiers(flags: number, isMethod: boolean): string {
  const parts: string[] = [];
  if (isMethod) {
    const access = flags & 0x0007;
    if (access === 0x0006) parts.push('public');
    else if (access === 0x0001) parts.push('private');
    else if (access === 0x0004) parts.push('protected');
    else if (access === 0x0003) parts.push('internal');
    else if (access === 0x0005) parts.push('protected internal');
    if (flags & 0x0010) parts.push('static');
    if (flags & 0x0400) parts.push('abstract');
    else if (flags & 0x0040) parts.push('virtual');
  } else {
    const vis = flags & 0x0007;
    if (vis === 0x0001 || vis === 0x0002) parts.push('public');
    else parts.push('internal');
    if (flags & 0x0080) parts.push('abstract');
    if (flags & 0x0100) parts.push('sealed');
  }
  return parts.join(' ');
}

function formatFieldModifiers(flags: number): string {
  const parts: string[] = [];
  const access = flags & 0x0007;
  if (access === 0x0006) parts.push('public');
  else if (access === 0x0001) parts.push('private');
  else if (access === 0x0004) parts.push('protected');
  else if (access === 0x0003) parts.push('internal');
  if (flags & 0x0010) parts.push('static');
  if (flags & 0x0020) parts.push('readonly');
  if (flags & 0x0040) parts.push('const');
  return parts.join(' ');
}

export function decompileDotNetAssembly(
  bytes: Uint8Array,
  bsjbOffset: number,
  sections: DotNetPESection[]
): DotNetDecompileResult {
  const empty: DotNetDecompileResult = {
    classes: [],
    metadataStrings: [],
    pinvokeImports: [],
  };
  if (bsjbOffset < 0 || bsjbOffset + 20 >= bytes.length) return empty;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoderUtf8 = new TextDecoder('utf-8', { fatal: false });
  const decoderUtf16 = new TextDecoder('utf-16le', { fatal: false });

  let streamsCount = 0;
  let pos = 0;
  try {
    const verLen = view.getUint32(bsjbOffset + 12, true);
    const flagsPos = bsjbOffset + 16 + verLen;
    if (flagsPos + 4 > bytes.length) return empty;
    streamsCount = view.getUint16(flagsPos + 2, true);
    pos = flagsPos + 4;
  } catch {
    return empty;
  }

  let stringsStart = 0;
  let stringsEnd = 0;
  let usStart = 0;
  let usEnd = 0;
  let blobStart = 0;
  let blobEnd = 0;
  let tablesStart = 0;
  let tablesEnd = 0;

  for (let s = 0; s < streamsCount && s < 16 && pos + 8 < bytes.length; s++) {
    const relOff = view.getUint32(pos, true);
    const size = view.getUint32(pos + 4, true);
    pos += 8;
    let name = '';
    for (let k = 0; k < 32 && pos < bytes.length; k++) {
      const ch = bytes[pos++];
      if (ch === 0) break;
      name += String.fromCharCode(ch);
    }
    while ((pos - bsjbOffset) % 4 !== 0 && pos < bytes.length) pos++;

    const aStart = bsjbOffset + relOff;
    const aEnd = Math.min(bytes.length, aStart + size);
    if (aStart <= 0 || aEnd <= aStart) continue;

    if (name === '#Strings') {
      stringsStart = aStart;
      stringsEnd = aEnd;
    } else if (name === '#US') {
      usStart = aStart;
      usEnd = aEnd;
    } else if (name === '#Blob') {
      blobStart = aStart;
      blobEnd = aEnd;
    } else if (name === '#~' || name === '#-') {
      tablesStart = aStart;
      tablesEnd = aEnd;
    }
  }

  const metadataStrings: string[] = [];
  if (stringsStart > 0) {
    const chunk = bytes.subarray(stringsStart, stringsEnd);
    let cur = 1;
    for (let i = 1; i < chunk.length && metadataStrings.length < 7000; i++) {
      if (chunk[i] === 0) {
        if (i - cur >= 3) {
          const str = decoderUtf8.decode(chunk.subarray(cur, i)).trim();
          if (str.length >= 3 && !/^[\s\x00-\x1f]+$/.test(str)) {
            metadataStrings.push(str);
          }
        }
        cur = i + 1;
      }
    }
  }

  const readUserStringByToken = (tokenOffset: number): string => {
    if (usStart <= 0) return '';
    const abs = usStart + tokenOffset;
    if (abs <= usStart || abs >= usEnd) return '';
    const { val: byteLen, nextPos } = readCompressedUint(bytes, abs);
    if (byteLen <= 1 || nextPos + byteLen - 1 > usEnd) return '';
    return decoderUtf16.decode(bytes.subarray(nextPos, nextPos + byteLen - 1));
  };

  if (usStart > 0) {
    let uPos = usStart + 1;
    while (uPos < usEnd && metadataStrings.length < 8000) {
      const { val: byteLen, nextPos } = readCompressedUint(bytes, uPos);
      if (byteLen <= 1 || nextPos + byteLen > usEnd) {
        uPos = Math.max(uPos + 1, nextPos + byteLen);
        continue;
      }
      const decoded = decoderUtf16.decode(bytes.subarray(nextPos, nextPos + byteLen - 1)).trim();
      if (decoded.length >= 3) metadataStrings.push(decoded);
      uPos = nextPos + byteLen;
    }
  }

  if (tablesStart <= 0 || tablesStart + 24 >= tablesEnd) {
    return { classes: [], metadataStrings, pinvokeImports: [] };
  }

  const heapSizes = bytes[tablesStart + 6];
  const strIdxSize = heapSizes & 0x01 ? 4 : 2;
  const guidIdxSize = heapSizes & 0x02 ? 4 : 2;
  const blobIdxSize = heapSizes & 0x04 ? 4 : 2;

  const validLo = view.getUint32(tablesStart + 8, true);
  const validHi = view.getUint32(tablesStart + 12, true);
  const isValidTable = (id: number): boolean => {
    if (id < 32) return ((validLo >>> id) & 1) !== 0;
    return ((validHi >>> (id - 32)) & 1) !== 0;
  };

  const rowCounts = new Uint32Array(64);
  let tCursor = tablesStart + 24;
  for (let id = 0; id < 64 && tCursor + 4 <= tablesEnd; id++) {
    if (isValidTable(id)) {
      rowCounts[id] = view.getUint32(tCursor, true);
      tCursor += 4;
    }
  }

  const simpleIdxSize = (tableId: number): number => (rowCounts[tableId] >= 65536 ? 4 : 2);
  const codedIdxSize = (tagBits: number, tables: number[]): number => {
    const threshold = 1 << (16 - tagBits);
    for (const t of tables) {
      if (rowCounts[t] >= threshold) return 4;
    }
    return 2;
  };

  const szTypeDefOrRef = codedIdxSize(2, [0x02, 0x01, 0x1b]);
  const szHasConstant = codedIdxSize(2, [0x04, 0x08, 0x17]);
  const szHasCustomAttr = codedIdxSize(
    5,
    [0x06, 0x04, 0x01, 0x02, 0x08, 0x09, 0x0a, 0x00, 0x0e, 0x17, 0x14, 0x11, 0x1a, 0x1b, 0x20, 0x23, 0x26, 0x27, 0x28, 0x2a, 0x2c, 0x2b]
  );
  const szHasFieldMarshal = codedIdxSize(1, [0x04, 0x08]);
  const szHasDeclSecurity = codedIdxSize(2, [0x02, 0x06, 0x20]);
  const szMemberRefParent = codedIdxSize(3, [0x02, 0x01, 0x1a, 0x06, 0x1b]);
  const szHasSemantics = codedIdxSize(1, [0x14, 0x17]);
  const szMethodDefOrRef = codedIdxSize(1, [0x06, 0x0a]);
  const szMemberForwarded = codedIdxSize(1, [0x04, 0x06]);
  const szImplementation = codedIdxSize(2, [0x26, 0x23, 0x27]);
  const szCustomAttrType = codedIdxSize(3, [0x06, 0x0a]);
  const szResolutionScope = codedIdxSize(2, [0x00, 0x1a, 0x23, 0x01]);
  const szTypeOrMethodDef = codedIdxSize(1, [0x02, 0x06]);

  const tableRowSize = (id: number): number => {
    switch (id) {
      case 0x00: return 2 + strIdxSize + guidIdxSize * 3;
      case 0x01: return szResolutionScope + strIdxSize * 2;
      case 0x02: return 4 + strIdxSize * 2 + szTypeDefOrRef + simpleIdxSize(0x04) + simpleIdxSize(0x06);
      case 0x03: return simpleIdxSize(0x04);
      case 0x04: return 2 + strIdxSize + blobIdxSize;
      case 0x05: return simpleIdxSize(0x06);
      case 0x06: return 8 + strIdxSize + blobIdxSize + simpleIdxSize(0x08);
      case 0x07: return simpleIdxSize(0x08);
      case 0x08: return 4 + strIdxSize;
      case 0x09: return simpleIdxSize(0x02) + szTypeDefOrRef;
      case 0x0a: return szMemberRefParent + strIdxSize + blobIdxSize;
      case 0x0b: return 2 + szHasConstant + blobIdxSize;
      case 0x0c: return szHasCustomAttr + szCustomAttrType + blobIdxSize;
      case 0x0d: return szHasFieldMarshal + blobIdxSize;
      case 0x0e: return 2 + szHasDeclSecurity + blobIdxSize;
      case 0x0f: return 6 + simpleIdxSize(0x02);
      case 0x10: return 4 + simpleIdxSize(0x04);
      case 0x11: return blobIdxSize;
      case 0x12: return simpleIdxSize(0x02) + simpleIdxSize(0x14);
      case 0x13: return simpleIdxSize(0x14);
      case 0x14: return 2 + strIdxSize + szTypeDefOrRef;
      case 0x15: return simpleIdxSize(0x02) + simpleIdxSize(0x17);
      case 0x16: return simpleIdxSize(0x17);
      case 0x17: return 2 + strIdxSize + blobIdxSize;
      case 0x18: return 2 + simpleIdxSize(0x06) + szHasSemantics;
      case 0x19: return simpleIdxSize(0x02) + szMethodDefOrRef * 2;
      case 0x1a: return strIdxSize;
      case 0x1b: return blobIdxSize;
      case 0x1c: return 2 + szMemberForwarded + strIdxSize + simpleIdxSize(0x1a);
      case 0x1d: return 4 + simpleIdxSize(0x04);
      case 0x1e: return 8;
      case 0x1f: return 4;
      case 0x20: return 16 + blobIdxSize + strIdxSize * 2;
      case 0x21: return 4;
      case 0x22: return 12;
      case 0x23: return 12 + blobIdxSize * 2 + strIdxSize * 2;
      case 0x24: return 4 + simpleIdxSize(0x23);
      case 0x25: return 12 + simpleIdxSize(0x23);
      case 0x26: return 4 + strIdxSize + blobIdxSize;
      case 0x27: return 8 + strIdxSize * 2 + szImplementation;
      case 0x28: return 8 + strIdxSize + szImplementation;
      case 0x29: return simpleIdxSize(0x02) * 2;
      case 0x2a: return 4 + szTypeOrMethodDef + strIdxSize;
      case 0x2b: return szMethodDefOrRef + blobIdxSize;
      case 0x2c: return simpleIdxSize(0x2a) + szTypeDefOrRef;
      default: return 0;
    }
  };

  const tableOffsets = new Int32Array(64).fill(-1);
  for (let id = 0; id <= 0x2c; id++) {
    if (!isValidTable(id)) continue;
    tableOffsets[id] = tCursor;
    tCursor += rowCounts[id] * tableRowSize(id);
    if (tCursor > tablesEnd) break;
  }

  const readField = (off: number, sz: number): number => {
    if (off < 0 || off + sz > tablesEnd) return 0;
    return sz === 4 ? view.getUint32(off, true) : view.getUint16(off, true);
  };
  const readStr = (strIdx: number): string =>
    stringsStart > 0 ? readUtf8Z(bytes, stringsStart + strIdx, stringsEnd, decoderUtf8) : '';

  // Parse TypeRef (0x01)
  const typeRefs: { ns: string; name: string }[] = [];
  if (tableOffsets[0x01] > 0) {
    const rowSz = tableRowSize(0x01);
    for (let r = 0; r < rowCounts[0x01] && r < 4000; r++) {
      const off = tableOffsets[0x01] + r * rowSz;
      const name = readStr(readField(off + szResolutionScope, strIdxSize));
      const ns = readStr(readField(off + szResolutionScope + strIdxSize, strIdxSize));
      typeRefs.push({ ns, name });
    }
  }

  // Parse ModuleRef (0x1A)
  const moduleRefs: string[] = [];
  if (tableOffsets[0x1a] > 0) {
    const rowSz = tableRowSize(0x1a);
    for (let r = 0; r < rowCounts[0x1a] && r < 500; r++) {
      moduleRefs.push(readStr(readField(tableOffsets[0x1a] + r * rowSz, strIdxSize)));
    }
  }

  // Parse Assembly name (0x20)
  let assemblyName: string | undefined;
  if (tableOffsets[0x20] > 0 && rowCounts[0x20] >= 1) {
    const off = tableOffsets[0x20];
    assemblyName = readStr(readField(off + 16 + blobIdxSize, strIdxSize));
  }

  // Parse TypeDef (0x02)
  interface TypeDefRow {
    flags: number;
    name: string;
    ns: string;
    extendsIdx: number;
    fieldList: number;
    methodList: number;
  }
  const typeDefs: TypeDefRow[] = [];
  if (tableOffsets[0x02] > 0) {
    const rowSz = tableRowSize(0x02);
    const fIdxSz = simpleIdxSize(0x04);
    const mIdxSz = simpleIdxSize(0x06);
    for (let r = 0; r < rowCounts[0x02] && r < 2000; r++) {
      const off = tableOffsets[0x02] + r * rowSz;
      const flags = view.getUint32(off, true);
      const name = readStr(readField(off + 4, strIdxSize));
      const ns = readStr(readField(off + 4 + strIdxSize, strIdxSize));
      const extendsIdx = readField(off + 4 + strIdxSize * 2, szTypeDefOrRef);
      const fieldList = readField(off + 4 + strIdxSize * 2 + szTypeDefOrRef, fIdxSz);
      const methodList = readField(off + 4 + strIdxSize * 2 + szTypeDefOrRef + fIdxSz, mIdxSz);
      typeDefs.push({ flags, name, ns, extendsIdx, fieldList, methodList });
    }
  }

  const resolveTypeDefOrRef = (coded: number): string => {
    if (coded === 0) return '';
    const tag = coded & 0x03;
    const row = coded >>> 2;
    if (row === 0) return '';
    if (tag === 0) return typeDefs[row - 1]?.name || '';
    if (tag === 1) return typeRefs[row - 1]?.name || '';
    return '';
  };

  // Parse Blob ElementType helper for method & field signatures
  const decodeBlobType = (p: number): { type: string; nextPos: number } => {
    if (p >= blobEnd) return { type: 'object', nextPos: p };
    const et = bytes[p++];
    switch (et) {
      case 0x01: return { type: 'void', nextPos: p };
      case 0x02: return { type: 'bool', nextPos: p };
      case 0x03: return { type: 'char', nextPos: p };
      case 0x04: return { type: 'sbyte', nextPos: p };
      case 0x05: return { type: 'byte', nextPos: p };
      case 0x06: return { type: 'short', nextPos: p };
      case 0x07: return { type: 'ushort', nextPos: p };
      case 0x08: return { type: 'int', nextPos: p };
      case 0x09: return { type: 'uint', nextPos: p };
      case 0x0a: return { type: 'long', nextPos: p };
      case 0x0b: return { type: 'ulong', nextPos: p };
      case 0x0c: return { type: 'float', nextPos: p };
      case 0x0d: return { type: 'double', nextPos: p };
      case 0x0e: return { type: 'string', nextPos: p };
      case 0x0f: {
        const inner = decodeBlobType(p);
        return { type: `${inner.type}*`, nextPos: inner.nextPos };
      }
      case 0x10: {
        const inner = decodeBlobType(p);
        return { type: `ref ${inner.type}`, nextPos: inner.nextPos };
      }
      case 0x11:
      case 0x12: {
        const tok = readCompressedUint(bytes, p);
        return { type: resolveTypeDefOrRef(tok.val) || 'object', nextPos: tok.nextPos };
      }
      case 0x15: {
        // GenericInst
        const base = decodeBlobType(p);
        const genCnt = readCompressedUint(bytes, base.nextPos);
        let cur = genCnt.nextPos;
        const gArgs: string[] = [];
        for (let g = 0; g < genCnt.val && g < 6; g++) {
          const arg = decodeBlobType(cur);
          gArgs.push(arg.type);
          cur = arg.nextPos;
        }
        return { type: `${base.type.replace(/`\d+$/, '')}<${gArgs.join(', ')}>`, nextPos: cur };
      }
      case 0x18: return { type: 'IntPtr', nextPos: p };
      case 0x19: return { type: 'UIntPtr', nextPos: p };
      case 0x1c: return { type: 'object', nextPos: p };
      case 0x1d: {
        const elem = decodeBlobType(p);
        return { type: `${elem.type}[]`, nextPos: elem.nextPos };
      }
      case 0x1f:
      case 0x20: {
        const tok = readCompressedUint(bytes, p);
        return decodeBlobType(tok.nextPos);
      }
      default:
        return { type: 'object', nextPos: p };
    }
  };

  const parseMethodBlob = (blobOff: number): { returnType: string; params: string[]; hasThis: boolean } => {
    if (blobStart <= 0 || blobOff <= 0 || blobStart + blobOff >= blobEnd) {
      return { returnType: 'void', params: [], hasThis: true };
    }
    const lenInfo = readCompressedUint(bytes, blobStart + blobOff);
    let p = lenInfo.nextPos;
    if (p >= blobEnd) return { returnType: 'void', params: [], hasThis: true };
    const callConv = bytes[p++];
    const hasThis = (callConv & 0x20) !== 0;
    if (callConv & 0x10) {
      // GenericParamCount
      p = readCompressedUint(bytes, p).nextPos;
    }
    const pCountInfo = readCompressedUint(bytes, p);
    p = pCountInfo.nextPos;
    const ret = decodeBlobType(p);
    p = ret.nextPos;
    const params: string[] = [];
    for (let i = 0; i < pCountInfo.val && i < 24 && p < blobEnd; i++) {
      const pt = decodeBlobType(p);
      params.push(pt.type);
      p = pt.nextPos;
    }
    return { returnType: ret.type, params, hasThis };
  };

  const parseFieldBlob = (blobOff: number): string => {
    if (blobStart <= 0 || blobOff <= 0 || blobStart + blobOff >= blobEnd) return 'object';
    const lenInfo = readCompressedUint(bytes, blobStart + blobOff);
    const p = lenInfo.nextPos;
    if (p >= blobEnd || bytes[p] !== 0x06) return 'object';
    return decodeBlobType(p + 1).type;
  };

  // Parse Field (0x04)
  interface FieldRow {
    flags: number;
    name: string;
    type: string;
  }
  const fields: FieldRow[] = [];
  if (tableOffsets[0x04] > 0) {
    const rowSz = tableRowSize(0x04);
    for (let r = 0; r < rowCounts[0x04] && r < 4000; r++) {
      const off = tableOffsets[0x04] + r * rowSz;
      const flags = view.getUint16(off, true);
      const name = readStr(readField(off + 2, strIdxSize));
      const type = parseFieldBlob(readField(off + 2 + strIdxSize, blobIdxSize));
      fields.push({ flags, name, type });
    }
  }

  // Parse Param (0x08)
  const paramsTable: { seq: number; name: string }[] = [];
  if (tableOffsets[0x08] > 0) {
    const rowSz = tableRowSize(0x08);
    for (let r = 0; r < rowCounts[0x08] && r < 8000; r++) {
      const off = tableOffsets[0x08] + r * rowSz;
      const seq = view.getUint16(off + 2, true);
      const name = readStr(readField(off + 4, strIdxSize));
      paramsTable.push({ seq, name });
    }
  }

  // Parse MethodDef (0x06)
  interface MethodRow {
    rva: number;
    flags: number;
    name: string;
    returnType: string;
    paramTypes: string[];
    hasThis: boolean;
    paramList: number;
    ownerName: string;
  }
  const methods: MethodRow[] = [];
  if (tableOffsets[0x06] > 0) {
    const rowSz = tableRowSize(0x06);
    for (let r = 0; r < rowCounts[0x06] && r < 5000; r++) {
      const off = tableOffsets[0x06] + r * rowSz;
      const rva = view.getUint32(off, true);
      const flags = view.getUint16(off + 6, true);
      const name = readStr(readField(off + 8, strIdxSize));
      const sig = parseMethodBlob(readField(off + 8 + strIdxSize, blobIdxSize));
      const paramList = readField(off + 8 + strIdxSize + blobIdxSize, simpleIdxSize(0x08));
      methods.push({
        rva,
        flags,
        name,
        returnType: sig.returnType,
        paramTypes: sig.params,
        hasThis: sig.hasThis,
        paramList,
        ownerName: '',
      });
    }
  }

  // Attach owner type names to methods & fields
  const fieldOwnerNames = new Map<number, string>();
  for (let t = 0; t < typeDefs.length; t++) {
    const td = typeDefs[t];
    const nextTd = typeDefs[t + 1];
    const mStart = Math.max(1, td.methodList);
    const mEnd = nextTd ? nextTd.methodList : methods.length + 1;
    for (let m = mStart; m < mEnd && m - 1 < methods.length; m++) {
      methods[m - 1].ownerName = td.name;
    }
    const fStart = Math.max(1, td.fieldList);
    const fEnd = nextTd ? nextTd.fieldList : fields.length + 1;
    for (let f = fStart; f < fEnd && f - 1 < fields.length; f++) {
      fieldOwnerNames.set(f, td.name);
    }
  }

  // Parse MemberRef (0x0A)
  interface MemberRefRow {
    owner: string;
    name: string;
    paramTypes: string[];
    returnType: string;
    hasThis: boolean;
  }
  const memberRefs: MemberRefRow[] = [];
  if (tableOffsets[0x0a] > 0) {
    const rowSz = tableRowSize(0x0a);
    for (let r = 0; r < rowCounts[0x0a] && r < 6000; r++) {
      const off = tableOffsets[0x0a] + r * rowSz;
      const parentCoded = readField(off, szMemberRefParent);
      const tag = parentCoded & 0x07;
      const pRow = parentCoded >>> 3;
      let owner = 'Object';
      if (tag === 0 && pRow > 0) owner = typeDefs[pRow - 1]?.name || 'Object';
      else if (tag === 1 && pRow > 0) owner = typeRefs[pRow - 1]?.name || 'Object';
      else if (tag === 2 && pRow > 0) owner = moduleRefs[pRow - 1] || 'Module';
      else if (tag === 3 && pRow > 0) owner = methods[pRow - 1]?.ownerName || 'Object';
      const name = readStr(readField(off + szMemberRefParent, strIdxSize));
      const blobOff = readField(off + szMemberRefParent + strIdxSize, blobIdxSize);
      const sig = parseMethodBlob(blobOff);
      memberRefs.push({
        owner,
        name,
        paramTypes: sig.params,
        returnType: sig.returnType,
        hasThis: sig.hasThis,
      });
    }
  }

  // Parse ImplMap (0x1C) for P/Invoke [DllImport] imports
  const pinvokeMap = new Map<number, string>();
  const pinvokeImports: string[] = [];
  if (tableOffsets[0x1c] > 0) {
    const rowSz = tableRowSize(0x1c);
    const modIdxSz = simpleIdxSize(0x1a);
    for (let r = 0; r < rowCounts[0x1c] && r < 1000; r++) {
      const off = tableOffsets[0x1c] + r * rowSz;
      const mf = readField(off + 2, szMemberForwarded);
      const importName = readStr(readField(off + 2 + szMemberForwarded, strIdxSize));
      const scopeRow = readField(off + 2 + szMemberForwarded + strIdxSize, modIdxSz);
      const dllName = moduleRefs[scopeRow - 1] || 'native.dll';
      if ((mf & 1) === 1) {
        const mRow = mf >>> 1;
        pinvokeMap.set(mRow, `[DllImport("${dllName}", EntryPoint = "${importName}")]`);
      }
      if (importName) pinvokeImports.push(`${dllName}!${importName}`);
    }
  }

  const resolveTokenCall = (token: number): {
    owner: string;
    name: string;
    argCount: number;
    isVoid: boolean;
    hasThis: boolean;
  } => {
    const table = token >>> 24;
    const row = token & 0x00ffffff;
    if (table === 0x06 && row > 0 && row <= methods.length) {
      const m = methods[row - 1];
      return {
        owner: m.ownerName || 'this',
        name: m.name,
        argCount: m.paramTypes.length,
        isVoid: m.returnType === 'void',
        hasThis: m.hasThis,
      };
    }
    if (table === 0x0a && row > 0 && row <= memberRefs.length) {
      const mr = memberRefs[row - 1];
      return {
        owner: mr.owner,
        name: mr.name,
        argCount: mr.paramTypes.length,
        isVoid: mr.returnType === 'void',
        hasThis: mr.hasThis,
      };
    }
    return { owner: 'Method', name: `token_0x${token.toString(16)}`, argCount: 0, isVoid: false, hasThis: false };
  };

  const resolveTokenField = (token: number): { owner: string; name: string } => {
    const table = token >>> 24;
    const row = token & 0x00ffffff;
    if (table === 0x04 && row > 0 && row <= fields.length) {
      return { owner: fieldOwnerNames.get(row) || 'this', name: fields[row - 1].name };
    }
    if (table === 0x0a && row > 0 && row <= memberRefs.length) {
      return { owner: memberRefs[row - 1].owner, name: memberRefs[row - 1].name };
    }
    return { owner: 'Field', name: `field_0x${token.toString(16)}` };
  };

  const resolveTokenType = (token: number): string => {
    const table = token >>> 24;
    const row = token & 0x00ffffff;
    if (table === 0x01 && row > 0 && row <= typeRefs.length) return typeRefs[row - 1].name;
    if (table === 0x02 && row > 0 && row <= typeDefs.length) return typeDefs[row - 1].name;
    return `Type_0x${token.toString(16)}`;
  };

  const decompileMethodBody = (mRow: MethodRow, paramNames: string[]): string[] => {
    const fOff = rvaToOffset(mRow.rva, sections);
    if (fOff < 0 || fOff >= bytes.length) return ['    // external or runtime-provided'];
    const b0 = bytes[fOff];
    let codeStart = 0;
    let codeSize = 0;
    if ((b0 & 0x03) === 0x02) {
      codeSize = b0 >>> 2;
      codeStart = fOff + 1;
    } else if ((b0 & 0x03) === 0x03 && fOff + 12 <= bytes.length) {
      const flags = view.getUint16(fOff, true);
      const hdrDwords = flags >>> 12;
      codeSize = view.getUint32(fOff + 4, true);
      codeStart = fOff + Math.max(12, hdrDwords * 4);
    } else {
      return ['    // native or malformed CIL header'];
    }

    const codeEnd = Math.min(bytes.length, codeStart + codeSize);
    if (codeEnd <= codeStart) return [];

    const out: string[] = [];
    const stack: string[] = [];
    const declaredLocals = new Set<number>();
    const pop = () => stack.pop() ?? '/* stack */';
    const argName = (idx: number): string => {
      if (mRow.hasThis) {
        if (idx === 0) return 'this';
        return paramNames[idx - 1] || `arg${idx - 1}`;
      }
      return paramNames[idx] || `arg${idx}`;
    };

    const setLocal = (slot: number, val: string) => {
      const prefix = declaredLocals.has(slot) ? '' : 'var ';
      declaredLocals.add(slot);
      out.push(`    ${prefix}loc_${slot} = ${val};`);
    };

    let pc = codeStart;
    let steps = 0;
    while (pc < codeEnd && steps < 2500) {
      steps++;
      const op = bytes[pc++];

      if (op === 0x00) continue; // nop
      if (op === 0x01) { out.push('    // break'); continue; }
      if (op >= 0x02 && op <= 0x05) { stack.push(argName(op - 0x02)); continue; }
      if (op >= 0x06 && op <= 0x09) { stack.push(`loc_${op - 0x06}`); continue; }
      if (op >= 0x0a && op <= 0x0d) { setLocal(op - 0x0a, pop()); continue; }
      if (op === 0x0e && pc < codeEnd) { stack.push(argName(bytes[pc++])); continue; }
      if (op === 0x0f && pc < codeEnd) { stack.push(`ref ${argName(bytes[pc++])}`); continue; }
      if (op === 0x10 && pc < codeEnd) { out.push(`    ${argName(bytes[pc++])} = ${pop()};`); continue; }
      if ((op === 0x11 || op === 0x12) && pc < codeEnd) { stack.push(`loc_${bytes[pc++]}`); continue; }
      if (op === 0x13 && pc < codeEnd) { setLocal(bytes[pc++], pop()); continue; }
      if (op === 0x14) { stack.push('null'); continue; }
      if (op === 0x15) { stack.push('-1'); continue; }
      if (op >= 0x16 && op <= 0x1e) { stack.push(`${op - 0x16}`); continue; }
      if (op === 0x1f && pc < codeEnd) { stack.push(`${view.getInt8(pc++)}`); continue; }
      if (op === 0x20 && pc + 4 <= codeEnd) { stack.push(`${view.getInt32(pc, true)}`); pc += 4; continue; }
      if (op === 0x21 && pc + 8 <= codeEnd) { stack.push(`${view.getBigInt64(pc, true)}L`); pc += 8; continue; }
      if (op === 0x22 && pc + 4 <= codeEnd) { stack.push(`${view.getFloat32(pc, true).toFixed(2)}f`); pc += 4; continue; }
      if (op === 0x23 && pc + 8 <= codeEnd) { stack.push(`${view.getFloat64(pc, true)}`); pc += 8; continue; }
      if (op === 0x25) { stack.push(stack[stack.length - 1] ?? '/* dup */'); continue; }
      if (op === 0x26) { const v = pop(); if (v && !v.startsWith('/*')) out.push(`    ${v};`); continue; }

      // Call / Callvirt / Newobj
      if ((op === 0x28 || op === 0x6f || op === 0x73) && pc + 4 <= codeEnd) {
        const tok = view.getUint32(pc, true);
        pc += 4;
        const info = resolveTokenCall(tok);
        const args: string[] = [];
        for (let i = 0; i < info.argCount; i++) args.unshift(pop());
        if (op === 0x73) {
          // newobj
          const typeName = info.owner;
          stack.push(`new ${typeName}(${args.join(', ')})`);
        } else {
          const target = info.hasThis ? pop() : info.owner;
          const expr = `${target}.${info.name}(${args.join(', ')})`;
          if (info.isVoid) out.push(`    ${expr};`);
          else stack.push(expr);
        }
        continue;
      }

      if (op === 0x2a) {
        // ret
        if (mRow.returnType !== 'void' && stack.length > 0) {
          out.push(`    return ${pop()};`);
        } else if (pc < codeEnd) {
          out.push('    return;');
        }
        continue;
      }

      // Short branches
      if (op >= 0x2b && op <= 0x37 && pc < codeEnd) {
        const disp = view.getInt8(pc++);
        const target = pc - codeStart + disp;
        if (op === 0x2b) {
          out.push(`    // goto IL_${target.toString(16)}`);
        } else if (op === 0x2c || op === 0x2d) {
          const cond = pop();
          out.push(`    if (${op === 0x2c ? `!${cond}` : cond}) goto IL_${target.toString(16)};`);
        } else {
          const b = pop();
          const a = pop();
          out.push(`    if (${a} /* br_${op.toString(16)} */ ${b}) goto IL_${target.toString(16)};`);
        }
        continue;
      }
      // Long branches
      if (op >= 0x38 && op <= 0x44 && pc + 4 <= codeEnd) {
        const disp = view.getInt32(pc, true);
        pc += 4;
        const target = pc - codeStart + disp;
        if (op === 0x38) {
          out.push(`    // goto IL_${target.toString(16)}`);
        } else if (op === 0x39 || op === 0x3a) {
          const cond = pop();
          out.push(`    if (${op === 0x39 ? `!${cond}` : cond}) goto IL_${target.toString(16)};`);
        } else {
          const b = pop();
          const a = pop();
          out.push(`    if (${a} /* br_${op.toString(16)} */ ${b}) goto IL_${target.toString(16)};`);
        }
        continue;
      }

      if (op === 0x45 && pc + 4 <= codeEnd) {
        const n = view.getUint32(pc, true);
        pc += 4 + Math.min(n, 512) * 4;
        pop();
        out.push('    // switch (...)');
        continue;
      }

      // Arithmetic / Bitwise
      if (op >= 0x58 && op <= 0x64) {
        const symMap: Record<number, string> = {
          0x58: '+', 0x59: '-', 0x5a: '*', 0x5b: '/', 0x5c: '/', 0x5d: '%', 0x5e: '%',
          0x5f: '&', 0x60: '|', 0x61: '^', 0x62: '<<', 0x63: '>>', 0x64: '>>',
        };
        const b = pop();
        const a = pop();
        stack.push(`(${a} ${symMap[op] || '?'} ${b})`);
        continue;
      }
      if (op === 0x65) { stack.push(`-${pop()}`); continue; }
      if (op === 0x66) { stack.push(`~${pop()}`); continue; }

      // ldstr
      if (op === 0x72 && pc + 4 <= codeEnd) {
        const tok = view.getUint32(pc, true);
        pc += 4;
        const str = readUserStringByToken(tok & 0x00ffffff);
        stack.push(JSON.stringify(str));
        continue;
      }

      // castclass / isinst / box / unbox
      if ((op === 0x74 || op === 0x75 || op === 0x8c || op === 0xa5) && pc + 4 <= codeEnd) {
        const t = resolveTokenType(view.getUint32(pc, true));
        pc += 4;
        const val = pop();
        stack.push(op === 0x75 ? `(${val} as ${t})` : op === 0x74 ? `((${t}) ${val})` : val);
        continue;
      }
      if (op === 0x7a) {
        out.push(`    throw ${pop()};`);
        continue;
      }

      // Fields
      if ((op === 0x7b || op === 0x7c || op === 0x7e || op === 0x7f) && pc + 4 <= codeEnd) {
        const f = resolveTokenField(view.getUint32(pc, true));
        pc += 4;
        if (op === 0x7e || op === 0x7f) stack.push(`${f.owner}.${f.name}`);
        else stack.push(`${pop()}.${f.name}`);
        continue;
      }
      if ((op === 0x7d || op === 0x80) && pc + 4 <= codeEnd) {
        const f = resolveTokenField(view.getUint32(pc, true));
        pc += 4;
        const val = pop();
        if (op === 0x80) out.push(`    ${f.owner}.${f.name} = ${val};`);
        else out.push(`    ${pop()}.${f.name} = ${val};`);
        continue;
      }

      // Arrays
      if (op === 0x8d && pc + 4 <= codeEnd) {
        const t = resolveTokenType(view.getUint32(pc, true));
        pc += 4;
        stack.push(`new ${t}[${pop()}]`);
        continue;
      }
      if (op === 0x8e) { stack.push(`${pop()}.Length`); continue; }
      if (op >= 0x90 && op <= 0x9b) { const idx = pop(); stack.push(`${pop()}[${idx}]`); continue; }
      if (op >= 0x9c && op <= 0xa2) {
        const val = pop(); const idx = pop(); const arr = pop();
        out.push(`    ${arr}[${idx}] = ${val};`);
        continue;
      }

      // 2-byte 0xFE opcodes
      if (op === 0xfe && pc < codeEnd) {
        const sub = bytes[pc++];
        if (sub === 0x01) { const b = pop(); const a = pop(); stack.push(`(${a} == ${b})`); continue; }
        if (sub === 0x02 || sub === 0x03) { const b = pop(); const a = pop(); stack.push(`(${a} > ${b})`); continue; }
        if (sub === 0x04 || sub === 0x05) { const b = pop(); const a = pop(); stack.push(`(${a} < ${b})`); continue; }
        if (sub === 0x06 && pc + 4 <= codeEnd) { pc += 4; continue; }
        if ((sub === 0x0c || sub === 0x0d || sub === 0x09 || sub === 0x0a) && pc + 2 <= codeEnd) {
          stack.push(`var_${view.getUint16(pc, true)}`); pc += 2; continue;
        }
        if ((sub === 0x0e || sub === 0x0b) && pc + 2 <= codeEnd) {
          out.push(`    var_${view.getUint16(pc, true)} = ${pop()};`); pc += 2; continue;
        }
        if (sub === 0x15 && pc + 4 <= codeEnd) { pc += 4; pop(); continue; }
        if (sub === 0x16 && pc + 4 <= codeEnd) { pc += 4; continue; }
      }

      if ((op >= 0xd0 && op <= 0xd2) && pc + 4 <= codeEnd) {
        stack.push(`typeof(${resolveTokenType(view.getUint32(pc, true))})`);
        pc += 4;
        continue;
      }
      if ((op === 0xdd || op === 0xde)) {
        pc += op === 0xdd ? 4 : 1;
        continue;
      }
    }

    return out;
  };

  // Emit one C# source file per TypeDef (skipping empty <Module> unless it owns methods)
  const classes: DotNetClassFile[] = [];
  for (let t = 0; t < typeDefs.length && classes.length < 180; t++) {
    const td = typeDefs[t];
    const nextTd = typeDefs[t + 1];
    const fStart = Math.max(1, td.fieldList);
    const fEnd = nextTd ? nextTd.fieldList : fields.length + 1;
    const mStart = Math.max(1, td.methodList);
    const mEnd = nextTd ? nextTd.methodList : methods.length + 1;

    if (td.name === '<Module>' && mStart >= mEnd && fStart >= fEnd) continue;

    const baseType = resolveTypeDefOrRef(td.extendsIdx);
    const showBase = baseType && baseType !== 'Object' && baseType !== 'ValueType' ? ` : ${baseType}` : '';
    const isEnum = baseType === 'Enum';
    const isIface = (td.flags & 0x0020) !== 0;
    const kindWord = isEnum ? 'enum' : isIface ? 'interface' : 'class';
    const mods = formatCSharpModifiers(td.flags, false);

    const lines: string[] = [];
    lines.push(`// Decompiled .NET CIL Assembly: ${assemblyName || 'UnknownAssembly'}`);
    if (td.ns) {
      lines.push(`namespace ${td.ns}`);
      lines.push('{');
    }
    const ind = td.ns ? '  ' : '';
    lines.push(`${ind}${mods} ${kindWord} ${td.name}${showBase}`.trimEnd());
    lines.push(`${ind}{`);

    for (let f = fStart; f < fEnd && f - 1 < fields.length; f++) {
      const fr = fields[f - 1];
      if (fr.name === 'value__' && isEnum) continue;
      const fMod = formatFieldModifiers(fr.flags);
      lines.push(`${ind}  ${fMod ? `${fMod} ` : ''}${fr.type} ${fr.name};`);
    }

    let methodCount = 0;
    for (let m = mStart; m < mEnd && m - 1 < methods.length; m++) {
      const mr = methods[m - 1];
      methodCount++;
      const nextMr = methods[m];
      const pStart = Math.max(1, mr.paramList);
      const pEnd = nextMr ? nextMr.paramList : paramsTable.length + 1;

      const paramNames: string[] = [];
      for (let pIdx = pStart; pIdx < pEnd && pIdx - 1 < paramsTable.length; pIdx++) {
        const pr = paramsTable[pIdx - 1];
        if (pr.seq > 0) paramNames[pr.seq - 1] = pr.name;
      }

      const paramDecls = mr.paramTypes.map((pt, i) => `${pt} ${paramNames[i] || `arg${i}`}`);
      const mMod = formatCSharpModifiers(mr.flags, true);
      const pinvokeAttr = pinvokeMap.get(m);

      lines.push('');
      if (pinvokeAttr) lines.push(`${ind}  ${pinvokeAttr}`);
      const declName = mr.name === '.ctor' ? td.name : mr.name === '.cctor' ? `static ${td.name}` : `${mr.returnType} ${mr.name}`;
      if (mr.rva === 0) {
        lines.push(`${ind}  ${mMod ? `${mMod} ` : ''}${pinvokeAttr ? 'extern ' : ''}${declName}(${paramDecls.join(', ')});`);
      } else {
        lines.push(`${ind}  ${mMod ? `${mMod} ` : ''}${declName}(${paramDecls.join(', ')})`);
        lines.push(`${ind}  {`);
        const body = decompileMethodBody(mr, paramNames);
        if (body.length === 0) {
          lines.push(`${ind}    // empty body`);
        } else {
          body.forEach((l) => lines.push(`${ind}${l}`));
        }
        lines.push(`${ind}  }`);
      }
    }

    lines.push(`${ind}}`);
    if (td.ns) lines.push('}');

    const cleanNs = td.ns ? td.ns.replace(/\./g, '/') + '/' : '';
    const safeName = td.name.replace(/[^\w.$`-]/g, '_');
    classes.push({
      path: `${cleanNs}${safeName}.cs`,
      source: lines.join('\n'),
      methodsCount: methodCount,
    });
  }

  return {
    classes,
    metadataStrings,
    pinvokeImports: Array.from(new Set(pinvokeImports)),
    assemblyName,
  };
}
