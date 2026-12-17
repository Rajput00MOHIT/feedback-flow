import React, { createContext, useContext, useState } from 'react';
import { X, CheckCircle2, AlertCircle, Info, Loader2 } from 'lucide-react';

interface Toast {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

const ToastContext = createContext<{
  toast: (message: string, type?: Toast['type']) => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = (message: string, type: Toast['type'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2.5 px-4 py-3 rounded-full border text-sm font-semibold bg-white ${
              t.type === 'success'
                ? 'border-[#27AD75]/40 text-[#0A0B0D]'
                : t.type === 'error'
                  ? 'border-rose-300 text-rose-700'
                  : 'border-[#EEF0F3] text-[#0A0B0D]'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#27AD75] shrink-0" />}
            {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-[#0052FF] shrink-0" />}
            <span className="flex-1">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const map: Record<string, string> = {
    ACTIVE: 'bg-[#27AD75]/12 text-[#1d8559] border-transparent',
    CONNECTED: 'bg-[#27AD75]/12 text-[#1d8559] border-transparent',
    OPTED_IN: 'bg-[#27AD75]/12 text-[#1d8559] border-transparent',
    PUBLISHED: 'bg-[#27AD75]/12 text-[#1d8559] border-transparent',
    DELIVERED: 'bg-[#27AD75]/12 text-[#1d8559] border-transparent',
    RESOLVED: 'bg-[#27AD75]/12 text-[#1d8559] border-transparent',
    SUCCESS: 'bg-[#27AD75]/12 text-[#1d8559] border-transparent',
    RESPONDED: 'bg-[#0052FF]/10 text-[#0052FF] border-transparent',
    SENT: 'bg-[#0052FF]/10 text-[#0052FF] border-transparent',
    IN_PROGRESS: 'bg-amber-500/12 text-amber-800 border-transparent',
    UNDER_REVIEW: 'bg-amber-500/12 text-amber-800 border-transparent',
    PENDING: 'bg-amber-500/12 text-amber-800 border-transparent',
    SCHEDULED: 'bg-amber-500/12 text-amber-800 border-transparent',
    PARTIALLY_DELIVERED: 'bg-amber-500/12 text-amber-800 border-transparent',
    PARTIAL: 'bg-amber-500/12 text-amber-800 border-transparent',
    NEW: 'bg-[#0052FF]/10 text-[#0052FF] border-transparent',
    DRAFT: 'bg-[#EEF0F3] text-[#5B616E] border-transparent',
    INACTIVE: 'bg-[#EEF0F3] text-[#5B616E] border-transparent',
    DISCONNECTED: 'bg-[#EEF0F3] text-[#5B616E] border-transparent',
    ARCHIVED: 'bg-[#EEF0F3] text-[#5B616E] border-transparent',
    FAILED: 'bg-rose-500/12 text-rose-700 border-transparent',
    ERROR: 'bg-rose-500/12 text-rose-700 border-transparent',
    OPTED_OUT: 'bg-rose-500/12 text-rose-700 border-transparent',
    NEGATIVE: 'bg-rose-500/12 text-rose-700 border-transparent',
  };

  const cls = map[normalized] || 'bg-[#EEF0F3] text-[#5B616E] border-transparent';
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  subtext,
  icon,
  highlight = 'default',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  highlight?: 'default' | 'danger' | 'success';
}) {
  return (
    <div className="bg-[#EEF0F3] rounded-3xl p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#5B616E]">{label}</span>
        {icon && <div className="text-[#8A919E]">{icon}</div>}
      </div>
      <div
        className={`mt-2 text-2xl font-semibold tracking-tight ${
          highlight === 'danger'
            ? 'text-rose-600'
            : highlight === 'success'
              ? 'text-[#27AD75]'
              : 'text-[#0A0B0D]'
        }`}
      >
        {value}
      </div>
      {subtext && <p className="mt-1 text-xs text-[#8A919E]">{subtext}</p>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0B0D]/40 p-4">
      <div className={`bg-white rounded-3xl border border-[#EEF0F3] w-full ${maxWidth} max-h-[90vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#EEF0F3]">
          <h3 className="text-lg font-semibold text-[#0A0B0D]">{title}</h3>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-[#5B616E] hover:text-[#0A0B0D] hover:bg-[#EEF0F3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-12 text-[#5B616E] gap-2 text-sm">
      <Loader2 className="w-5 h-5 animate-spin text-[#0052FF]" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-[#EEF0F3] rounded-3xl p-10 text-center">
      <h4 className="text-base font-semibold text-[#0A0B0D]">{title}</h4>
      <p className="mt-1 text-sm text-[#5B616E] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
