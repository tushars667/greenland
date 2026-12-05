import { formatCheckIn, formatCheckOut, formatIndianPhone } from './stay-rules.js';

function enabled() {
  return String(process.env.MSG91_ENABLED || '').toLowerCase() === 'true';
}

export function normalizeWhatsAppNumber(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

function requiredConfig() {
  const authkey = process.env.MSG91_AUTHKEY;
  const integratedNumber = normalizeWhatsAppNumber(process.env.MSG91_INTEGRATED_NUMBER);
  if (!authkey || !integratedNumber) return null;
  return { authkey, integratedNumber };
}

function isPublicReceiptUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1';
  } catch {
    return false;
  }
}

async function sendTemplate({ templateName, language = 'en', recipients, components }) {
  if (!enabled()) return { skipped: true, reason: 'MSG91 disabled' };

  const config = requiredConfig();
  if (!config || !templateName) return { skipped: true, reason: 'MSG91 not configured' };

  const to = [...new Set((recipients || []).map(normalizeWhatsAppNumber).filter(Boolean))];
  if (!to.length) return { skipped: true, reason: 'No valid recipients' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch('https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        authkey: config.authkey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        integrated_number: config.integratedNumber,
        content_type: 'template',
        payload: {
          messaging_product: 'whatsapp',
          type: 'template',
          template: {
            name: templateName,
            language: { code: language, policy: 'deterministic' },
            to_and_components: [{ to, components }]
          }
        }
      }),
      signal: controller.signal
    });

    const raw = await response.text();
    let payload = null;
    try { payload = raw ? JSON.parse(raw) : null; } catch {}

    if (!response.ok || payload?.hasError === true || payload?.status === 'error') {
      throw new Error(`MSG91 WhatsApp request failed (${response.status}).`);
    }

    return { ok: true, requestId: payload?.request_id || null, recipients: to.length };
  } finally {
    clearTimeout(timeout);
  }
}

export function getAlertNumbers() {
  return [...new Set(
    String(process.env.MSG91_ALERT_NUMBERS || '')
      .split(',')
      .map(value => normalizeWhatsAppNumber(value))
      .filter(Boolean)
  )];
}
export function getMsg91Diagnostics() {
  return {
    enabled: String(process.env.MSG91_ENABLED || '').toLowerCase() === 'true',
    authkeyConfigured: Boolean(process.env.MSG91_AUTHKEY),
    integratedNumberConfigured: Boolean(
      normalizeWhatsAppNumber(process.env.MSG91_INTEGRATED_NUMBER)
    ),
    guestTemplateConfigured: Boolean(process.env.MSG91_GUEST_TEMPLATE),
    alertTemplateConfigured: Boolean(process.env.MSG91_ALERT_TEMPLATE),
    alertRecipientsConfigured: getAlertNumbers().length > 0
  };
}
export async function sendGuestBookingWhatsApp(booking, { receiptUrl }) {
  if (!booking?.guest_phone) return { skipped: true, reason: 'Guest phone missing' };
  if (!isPublicReceiptUrl(receiptUrl)) {
    return { skipped: true, reason: 'Receipt URL must be public HTTPS' };
  }

  const roomLabel = `${booking.room_count} x ${booking.room_name || booking.room_type}`;

  return sendTemplate({
    templateName: process.env.MSG91_GUEST_TEMPLATE,
    language: process.env.MSG91_GUEST_TEMPLATE_LANGUAGE || 'en',
    recipients: [booking.guest_phone],
    components: {
      header_1: { type: 'document', value: receiptUrl },
      body_1: { type: 'text', value: String(booking.guest_name || '') },
      body_2: { type: 'text', value: String(booking.code || '') },
      body_3: { type: 'text', value: formatCheckIn(booking.check_in) },
      body_4: { type: 'text', value: formatCheckOut(booking.check_out) },
      body_5: { type: 'text', value: roomLabel },
      body_6: { type: 'text', value: String(booking.guest_count || '') },
      body_7: { type: 'text', value: String(booking.amount_paid || booking.payment_due || 0) }
    }
  });
}

export async function sendHotelBookingWhatsAppAlert(booking) {
  const recipients = getAlertNumbers();
  if (!recipients.length) return { skipped: true, reason: 'No hotel/owner alert numbers configured' };

  const roomLabel = `${booking.room_count} x ${booking.room_name || booking.room_type}`;

  return sendTemplate({
    templateName: process.env.MSG91_ALERT_TEMPLATE,
    language: process.env.MSG91_ALERT_TEMPLATE_LANGUAGE || 'en',
    recipients,
    components: {
      body_1: { type: 'text', value: String(booking.code || '') },
      body_2: { type: 'text', value: String(booking.guest_name || '') },
      body_3: { type: 'text', value: formatIndianPhone(booking.guest_phone) },
      body_4: { type: 'text', value: formatCheckIn(booking.check_in) },
      body_5: { type: 'text', value: formatCheckOut(booking.check_out) },
      body_6: { type: 'text', value: roomLabel },
      body_7: { type: 'text', value: String(booking.guest_count || '') },
      body_8: { type: 'text', value: String(booking.amount_paid || booking.payment_due || 0) }
    }
  });
}
