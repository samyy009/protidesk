import React from 'react';
import { Link } from 'react-router-dom';
import { Leaf } from 'lucide-react';

export default function StitchBrandMark({
  to = '/',
  subtitle = 'Fresh local street food',
  showSubtitle = true,
  className = '',
}) {
  const content = (
    <div className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-light-primary text-light-on-primary shadow-sm">
        <Leaf className="h-5 w-5" strokeWidth={2.2} />
      </div>
      <div className="min-w-0 leading-tight">
        <span className="block font-headline text-title-lg text-light-on-surface">
          ProtiDesk
        </span>
        {showSubtitle && (
          <span className="hidden truncate font-body text-body-sm text-light-on-surface-variant sm:block">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );

  if (!to) return content;

  return (
    <Link to={to} className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 rounded-md">
      {content}
    </Link>
  );
}
