import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error';
  message: string;
}

interface ToastBannerProps {
  toast: ToastItem | null;
  onDismiss: () => void;
}

function formatToastMessage(raw: string): string {
  const trimmed = (raw || '').trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && typeof parsed.error === 'string') {
        const op = parsed.operationType ? ` (${parsed.operationType}` : '';
        const path = parsed.path ? ` ${parsed.path})` : op ? ')' : '';
        return `${parsed.error}${op}${path}`;
      }
    } catch {
      // Fallback to raw message
    }
  }
  return trimmed;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, toast.type === 'error' ? 12000 : 4200);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const isSuccess = toast.type === 'success';
  const displayMsg = formatToastMessage(toast.message);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed bottom-5 end-5 z-50 flex items-start gap-3 px-4 py-3 rounded-lg border bg-white text-sm font-medium shadow-lg w-[calc(100vw-2.5rem)] max-w-md ${
        isSuccess ? 'border-emerald-200 text-emerald-900' : 'border-red-200 text-red-900'
      }`}
    >
      {isSuccess ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
      ) : (
        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
      )}
      <span className="flex-1 min-w-0 leading-snug break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
        {displayMsg}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-slate-400 hover:text-slate-700 transition-colors shrink-0 mt-0.5"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
