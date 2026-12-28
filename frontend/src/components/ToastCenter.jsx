import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Bell,
  Radio,
  X,
} from 'lucide-react';

const VARIANT_STYLES = {
  success: {
    wrap: 'border-pd-secondary/40 bg-pd-surface-lowest text-pd-ink',
    badge: 'bg-pd-secondary-container text-pd-on-secondary-container',
    Icon: CheckCircle2,
  },
  warning: {
    wrap: 'border-pd-warning/60 bg-amber-50 text-amber-950',
    badge: 'bg-amber-200 text-amber-950',
    Icon: AlertTriangle,
  },
  error: {
    wrap: 'border-pd-error/60 bg-pd-error-container text-pd-on-error-container',
    badge: 'bg-pd-error text-white',
    Icon: AlertOctagon,
  },
  live: {
    wrap: 'border-pd-primary/40 bg-pd-primary text-pd-on-primary',
    badge: 'bg-white/20 text-white',
    Icon: Radio,
  },
  info: {
    wrap: 'border-pd-outline-variant bg-pd-surface-lowest text-pd-ink',
    badge: 'bg-pd-surface-container text-pd-primary',
    Icon: Bell,
  },
};

/**
 * In-page popup & warning notification stack (replaces blocking browser alerts).
 */
export default function ToastCenter({ toasts = [], onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="no-print pointer-events-none fixed left-1/2 top-16 z-50 flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-3 md:bottom-5 md:left-auto md:right-4 md:top-auto md:translate-x-0"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.type] || VARIANT_STYLES.info;
        const Icon = style.Icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border p-3 shadow-lg transition-all duration-200 ${style.wrap}`}
          >
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${style.badge}`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              {toast.title && (
                <p className="text-xs font-extrabold leading-tight">{toast.title}</p>
              )}
              {toast.message && (
                <p className="mt-0.5 text-[11px] leading-snug opacity-90">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="shrink-0 rounded-full p-1 opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
