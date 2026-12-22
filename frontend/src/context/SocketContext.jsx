import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getToken } from '../api/client';
import { useAuth } from './AuthContext';

const SocketContext = createContext({
  socket: null,
  connected: false,
  notifications: [],
  unreadCount: 0,
  liveBanner: null,
  dismissBanner: () => {},
  markAllRead: () => {},
  clearNotifications: () => {},
});

export const useSocket = () => useContext(SocketContext);

function resolveSocketUrl() {
  const apiBase = import.meta.env.VITE_API_URL || '/api/v1';
  if (apiBase.startsWith('http://') || apiBase.startsWith('https://')) {
    return new URL(apiBase).origin;
  }
  return window.location.origin;
}

const NOTIFIABLE_EVENTS = [
  { event: 'approval:new', getRoute: () => '/app/approvals' },
  { event: 'approval:decided', getRoute: (role) => (['security_guard', 'security_supervisor'].includes(role) ? '/guard/expected' : '/app/visitors') },
  { event: 'gate:checked_in', getRoute: (role) => (['security_guard', 'security_supervisor'].includes(role) ? '/guard/inside' : '/app/visitors') },
  { event: 'gate:checked_out', getRoute: (role) => (['security_guard', 'security_supervisor'].includes(role) ? '/guard/history' : '/app/visitors') },
  { event: 'company:subscription_updated', getRoute: () => '/app/subscription' },
  { event: 'admin:renewal_requested', getRoute: () => '/super/subscriptions' },
];

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveBanner, setLiveBanner] = useState(null);
  const [tokenVersion, setTokenVersion] = useState(0);
  const bannerTimerRef = useRef(null);

  useEffect(() => {
    const onTokenChange = () => setTokenVersion((v) => v + 1);
    window.addEventListener('entrymate:token', onTokenChange);
    return () => window.removeEventListener('entrymate:token', onTokenChange);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!user || !token) {
      setConnected(false);
      setSocket((prev) => {
        if (prev) prev.disconnect();
        return null;
      });
      if (!user) {
        setNotifications([]);
        setUnreadCount(0);
        setLiveBanner(null);
      }
      return;
    }

    const s = io(resolveSocketUrl(), {
      auth: { token },
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', () => {
      setConnected(false);
      const latest = getToken();
      if (latest) s.auth = { token: latest };
    });

    const handlers = NOTIFIABLE_EVENTS.map(({ event, getRoute }) => {
      const fn = (payload = {}) => {
        if (!payload?.title && !payload?.message) return;
        const item = {
          id: `${event}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          event,
          title: payload.title || 'Live update',
          message: payload.message || '',
          referenceId: payload.referenceId || '',
          to: getRoute(user.role),
          at: payload.at || new Date().toISOString(),
        };
        setNotifications((prev) => [item, ...prev].slice(0, 20));
        setUnreadCount((c) => Math.min(99, c + 1));
        setLiveBanner(item);
        if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = setTimeout(() => setLiveBanner(null), 5000);
      };
      s.on(event, fn);
      return [event, fn];
    });

    setSocket(s);

    return () => {
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      handlers.forEach(([event, fn]) => s.off(event, fn));
      s.disconnect();
      setConnected(false);
    };
  }, [user?._id, user?.role, tokenVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const dismissBanner = useCallback(() => setLiveBanner(null), []);
  const markAllRead = useCallback(() => setUnreadCount(0), []);
  const clearNotifications = useCallback(() => {
    setNotifications([]);
    setUnreadCount(0);
  }, []);

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        notifications,
        unreadCount,
        liveBanner,
        dismissBanner,
        markAllRead,
        clearNotifications,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

/**
 * Subscribe to one or more Socket.IO event names. Cleans up automatically
 * and keeps the latest handler reference without re-subscribing.
 */
export function useSocketEvent(events, handler) {
  const { socket } = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const key = Array.isArray(events) ? events.join('|') : String(events || '');

  useEffect(() => {
    if (!socket || !key) return;
    const eventList = key.split('|').filter(Boolean);
    const listener = (payload) => handlerRef.current?.(payload);
    eventList.forEach((ev) => socket.on(ev, listener));
    return () => {
      eventList.forEach((ev) => socket.off(ev, listener));
    };
  }, [socket, key]);
}
