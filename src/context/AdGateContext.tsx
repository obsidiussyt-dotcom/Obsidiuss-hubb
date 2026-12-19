import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AdGateModal } from '../components/AdGateModal';

const SESSION_UNLOCK_KEY = 'obsidiuss_download_ad_unlocked_v1';

interface AdGateContextValue {
  adUnlocked: boolean;
  requestDownload: (fileName: string, onProceed: () => void | Promise<void>) => void;
}

const AdGateContext = createContext<AdGateContextValue | undefined>(undefined);

function readSessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(SESSION_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionUnlocked(): void {
  try {
    sessionStorage.setItem(SESSION_UNLOCK_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export const AdGateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [adUnlocked, setAdUnlocked] = useState<boolean>(() => readSessionUnlocked());
  const [modalOpen, setModalOpen] = useState(false);
  const [pendingFileName, setPendingFileName] = useState('Download');
  const pendingActionRef = useRef<(() => void | Promise<void>) | null>(null);

  const requestDownload = useCallback(
    (fileName: string, onProceed: () => void | Promise<void>) => {
      if (adUnlocked || readSessionUnlocked()) {
        if (!adUnlocked) setAdUnlocked(true);
        void onProceed();
        return;
      }
      pendingActionRef.current = onProceed;
      setPendingFileName(fileName.trim() || 'Download');
      setModalOpen(true);
    },
    [adUnlocked]
  );

  const handleClose = useCallback(() => {
    setModalOpen(false);
    pendingActionRef.current = null;
  }, []);

  const handleUnlockedAndContinue = useCallback(() => {
    writeSessionUnlocked();
    setAdUnlocked(true);
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    setModalOpen(false);
    if (action) {
      void action();
    }
  }, []);

  return (
    <AdGateContext.Provider value={{ adUnlocked, requestDownload }}>
      {children}
      <AdGateModal
        isOpen={modalOpen}
        fileName={pendingFileName}
        onUnlockedAndContinue={handleUnlockedAndContinue}
        onClose={handleClose}
      />
    </AdGateContext.Provider>
  );
};

export function triggerAnchorDownload(rawUrl: string, forceDownload = false): void {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return;
  const isLocal = trimmed.startsWith('/');
  const isHttp = /^https?:\/\//i.test(trimmed);
  if (!isLocal && !isHttp) return;

  const targetUrl =
    isLocal && trimmed.startsWith('/files/') && !trimmed.includes('download=')
      ? `${trimmed}?download=1`
      : trimmed;

  const link = document.createElement('a');
  link.href = targetUrl;
  if (!isLocal) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  if (forceDownload || isLocal) {
    link.download = '';
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function useAdGate(): AdGateContextValue {
  const ctx = useContext(AdGateContext);
  if (!ctx) {
    throw new Error('useAdGate must be used within AdGateProvider');
  }
  return ctx;
}
