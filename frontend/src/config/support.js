/**
 * Public support & legal entity configuration.
 * Set optional values in frontend/.env (local) and Vercel Environment Variables (production).
 * Never stores secrets or API keys — and intentionally avoids inventing fake emails/numbers.
 */
const rawEmail = String(import.meta.env?.VITE_SUPPORT_EMAIL || '').trim();
const rawPhone = String(import.meta.env?.VITE_SUPPORT_PHONE || '').trim();
const rawWhatsapp = String(import.meta.env?.VITE_SUPPORT_WHATSAPP || '').trim();
const rawHours = String(import.meta.env?.VITE_SUPPORT_HOURS || '').trim();
const rawEntity = String(import.meta.env?.VITE_LEGAL_ENTITY || '').trim();

export const SUPPORT_CONFIG = {
  email: rawEmail,
  phone: rawPhone,
  whatsapp: rawWhatsapp.replace(/\D/g, ''),
  hours: rawHours || 'Mon–Sat, 8:00 AM – 6:00 PM IST',
  legalEntity: rawEntity || 'ProtiDesk Pilot Team',
  hasDirectContact: Boolean(rawEmail || rawPhone || rawWhatsapp),
};

export function getSupportMailto(subject = 'ProtiDesk Support', body = '') {
  if (!SUPPORT_CONFIG.email) return '';
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  const qs = params.toString();
  return `mailto:${SUPPORT_CONFIG.email}${qs ? `?${qs}` : ''}`;
}

export function getSupportWhatsappUrl(text = 'Hi ProtiDesk team, I need help with my account.') {
  if (!SUPPORT_CONFIG.whatsapp) return '';
  return `https://wa.me/${SUPPORT_CONFIG.whatsapp}?text=${encodeURIComponent(text)}`;
}
