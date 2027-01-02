import React from 'react';
import { Mail, MessageCircle, Phone } from 'lucide-react';
import {
  SUPPORT_CONFIG,
  getSupportMailto,
  getSupportWhatsappUrl,
} from '../config/support';

export default function SupportContact({
  subject = 'ProtiDesk Support',
  body = '',
  compact = false,
}) {
  const mailto = getSupportMailto(subject, body);
  const waUrl = getSupportWhatsappUrl(body || `Hi ProtiDesk team (${subject}).`);

  if (!SUPPORT_CONFIG.hasDirectContact) {
    return (
      <span className={compact ? 'text-xs text-light-on-surface-variant' : 'font-body text-body-sm text-light-on-surface-variant'}>
        Support contact not set yet (configure{' '}
        <code className="font-mono text-mono-sm">VITE_SUPPORT_EMAIL</code> in Vercel).
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-body-sm text-light-on-surface-variant">
      {mailto && (
        <a
          href={mailto}
          className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
        >
          <Mail className="h-3.5 w-3.5" />
          {SUPPORT_CONFIG.email}
        </a>
      )}
      {SUPPORT_CONFIG.phone && (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Phone className="h-3.5 w-3.5 text-light-primary" />
          {SUPPORT_CONFIG.phone}
        </span>
      )}
      {waUrl && (
        <a
          href={waUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          WhatsApp
        </a>
      )}
    </span>
  );
}
