import { AlertTriangle, Info, X, XCircle } from 'lucide-react';
import { ToastItem } from '../hooks/useToast';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-11 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.level === 'error' ? XCircle : toast.level === 'warning' ? AlertTriangle : Info;
        const borderClass =
          toast.level === 'error'
            ? 'border-red-500/40'
            : toast.level === 'warning'
              ? 'border-[#F97316]/50'
              : 'border-[#2F81F7]/45';
        const iconColor =
          toast.level === 'error'
            ? 'text-red-400'
            : toast.level === 'warning'
              ? 'text-[#F97316]'
              : 'text-[#2F81F7]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-lg bg-[#1A1E26] border ${borderClass} p-3.5 shadow-xl`}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#EDF0F5]">{toast.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#A0A8B8]">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Đóng thông báo"
              className="p-1 rounded text-[#6C7587] hover:text-[#EDF0F5] hover:bg-[#232834] transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
