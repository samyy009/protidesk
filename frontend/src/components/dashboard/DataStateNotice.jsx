import React from 'react';
import { AlertCircle, Database, Loader2 } from 'lucide-react';

export function DashboardLoading({ label = 'Loading live data from Supabase...' }) {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-xl text-center shadow-sm">
      <Loader2 className="h-6 w-6 animate-spin text-light-primary" />
      <p className="font-body text-body-md text-light-on-surface-variant">{label}</p>
    </div>
  );
}

export function DataStateNotice({ type = 'info', title, description, action = null }) {
  const styles =
    type === 'error'
      ? 'border-light-error/30 bg-light-error-container/50 text-light-on-error-container'
      : type === 'warning'
      ? 'border-warm-orange/30 bg-warm-tint text-light-secondary'
      : 'border-light-primary/25 bg-fresh-tint/70 text-light-primary';

  const Icon = type === 'info' ? Database : AlertCircle;

  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border p-gutter-md sm:flex-row sm:items-center sm:justify-between ${styles}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0">
          {title && <p className="font-label text-label-lg">{title}</p>}
          {description && (
            <p className="mt-0.5 font-body text-body-sm opacity-90">{description}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyStateCard({ icon: Icon, title, description, action = null }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest px-gutter-md py-12 text-center shadow-sm">
      {Icon && (
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface-variant">
          <Icon className="h-6 w-6" />
        </span>
      )}
      <h3 className="mt-1 font-headline text-title-lg text-light-on-surface">{title}</h3>
      {description && (
        <p className="max-w-md font-body text-body-md text-light-on-surface-variant">
          {description}
        </p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
