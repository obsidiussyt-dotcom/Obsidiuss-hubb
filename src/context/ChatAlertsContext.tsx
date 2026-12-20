import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface ChatAlertsContextType {
  unreadByRoom: Record<string, number>;
  totalUnread: number;
  markRoomRead: (roomId: string) => void;
  setActiveViewingRoom: (roomId: string | null) => void;
  clearAllUnread: () => void;
}

const ChatAlertsContext = createContext<ChatAlertsContextType | undefined>(undefined);

const STORAGE_KEY = 'obsidiuss_chat_unread_v1';

export const ChatAlertsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, session } = useAuth();
  const { showToast } = useToast();
  const token = session?.access_token || null;

  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  const activeRoomRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(user?.id || null);
  const reconnectTimerRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    userIdRef.current = user?.id || null;
  }, [user?.id]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(unreadByRoom));
    } catch {
      // ignore quota errors
    }
  }, [unreadByRoom]);

  const setActiveViewingRoom = useCallback((roomId: string | null) => {
    activeRoomRef.current = roomId;
    if (roomId) {
      setUnreadByRoom((prev) => {
        if (!prev[roomId]) return prev;
        const next = { ...prev };
        delete next[roomId];
        return next;
      });
    }
  }, []);

  const markRoomRead = useCallback((roomId: string) => {
    setUnreadByRoom((prev) => {
      if (!prev[roomId]) return prev;
      const next = { ...prev };
      delete next[roomId];
      return next;
    });
  }, []);

  const clearAllUnread = useCallback(() => {
    setUnreadByRoom({});
  }, []);

  useEffect(() => {
    let closedByCleanup = false;
    let attempt = 0;

    const connect = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let socket: WebSocket;
      try {
        socket = new WebSocket(`${proto}//${window.location.host}/ws/chat`);
      } catch {
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        attempt = 0;
        if (token) {
          socket.send(JSON.stringify({ type: 'auth', token }));
        }
      };

      socket.onmessage = (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data || '{}')) as Record<string, unknown>;
        } catch {
          return;
        }
        if (data.type !== 'room:activity') return;
        const roomId = String(data.roomId || '');
        const authorId = String(data.authorId || '');
        if (!roomId || (userIdRef.current && authorId === userIdRef.current)) return;
        if (activeRoomRef.current === roomId) return;

        setUnreadByRoom((prev) => ({
          ...prev,
          [roomId]: (prev[roomId] || 0) + 1,
        }));

        const roomName = String(data.roomName || 'Chat');
        const authorName = String(data.authorName || 'Member');
        const preview = String(data.preview || 'New message');
        showToast(`${authorName} in ${roomName}: ${preview}`, 'info');
      };

      socket.onclose = () => {
        if (closedByCleanup) return;
        const delay = Math.min(12_000, 1500 * Math.pow(1.6, attempt++));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      wsRef.current = null;
    };
  }, [token, showToast]);

  const totalUnread = useMemo(
    () => Object.values(unreadByRoom).reduce((sum, n) => sum + n, 0),
    [unreadByRoom]
  );

  return (
    <ChatAlertsContext.Provider
      value={{
        unreadByRoom,
        totalUnread,
        markRoomRead,
        setActiveViewingRoom,
        clearAllUnread,
      }}
    >
      {children}
    </ChatAlertsContext.Provider>
  );
};

export function useChatAlerts() {
  const ctx = useContext(ChatAlertsContext);
  if (!ctx) throw new Error('useChatAlerts must be used inside ChatAlertsProvider');
  return ctx;
}
