import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

export type NotificationType = 'success' | 'info' | 'warning' | 'error';

export interface NotificationPayload {
  type: NotificationType;
  title: string;
  message?: string;
  durationMs?: number;
}

export interface ConfirmPayload {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void | Promise<void>;
}

interface ActiveNotification extends NotificationPayload {
  id: number;
}

interface NotificationContextValue {
  notification: ActiveNotification | null;
  confirmDialog: ConfirmPayload | null;
  showNotification: (payload: NotificationPayload) => void;
  dismissNotification: () => void;
  showConfirm: (payload: ConfirmPayload) => void;
  dismissConfirm: () => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [notification, setNotification] = useState<ActiveNotification | null>(
    null
  );
  const [confirmDialog, setConfirmDialog] = useState<ConfirmPayload | null>(
    null
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idCounter = useRef(0);

  const dismissNotification = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setNotification(null);
  }, []);

  const showNotification = useCallback(
    (payload: NotificationPayload) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      idCounter.current += 1;
      const next: ActiveNotification = {
        ...payload,
        id: idCounter.current,
      };
      setNotification(next);

      const duration = payload.durationMs ?? 3400;
      if (duration > 0) {
        timerRef.current = setTimeout(() => {
          setNotification((curr) => (curr?.id === next.id ? null : curr));
          timerRef.current = null;
        }, duration);
      }
    },
    []
  );

  const showConfirm = useCallback((payload: ConfirmPayload) => {
    setConfirmDialog(payload);
  }, []);

  const dismissConfirm = useCallback(() => {
    setConfirmDialog(null);
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notification,
      confirmDialog,
      showNotification,
      dismissNotification,
      showConfirm,
      dismissConfirm,
    }),
    [
      notification,
      confirmDialog,
      showNotification,
      dismissNotification,
      showConfirm,
      dismissConfirm,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotification(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error(
      'useNotification must be used inside NotificationProvider'
    );
  }
  return ctx;
}
