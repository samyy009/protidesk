import React from 'react';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';

/**
 * Displays pending change requests submitted by the Food Partner awaiting Admin approval.
 */
export default function PendingChangesBanner({
  requests = [],
  entityTypes = [],
  heading = 'Changes awaiting Admin approval',
}) {
  const pending = (requests || []).filter(
    (r) =>
      r.status === 'PENDING' &&
      (entityTypes.length === 0 || entityTypes.includes(r.entity_type))
  );

  if (pending.length === 0) return null;

  return (
    <div className="rounded-lg border border-warm-orange/35 bg-warm-tint p-gutter-md text-light-secondary">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0" />
          <p className="font-label text-label-lg">
            {heading} ({pending.length})
          </p>
        </div>
        <Link
          to="/partner/requests"
          className="font-label text-label-md underline hover:opacity-80"
        >
          View all requests
        </Link>
      </div>
      <ul className="mt-2 space-y-1 font-body text-body-sm">
        {pending.slice(0, 3).map((req) => (
          <li key={req.id} className="truncate">
            · {req.title}
          </li>
        ))}
        {pending.length > 3 && (
          <li className="font-label text-label-sm opacity-80">
            +{pending.length - 3} more pending request(s)
          </li>
        )}
      </ul>
    </div>
  );
}
