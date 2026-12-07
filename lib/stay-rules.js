import { formatHotelDate } from './date-format.js';

export const HOTEL_CHECK_IN_TIME = '12:00 PM';
export const HOTEL_CHECK_OUT_TIME = '10:00 AM';

export function formatCheckIn(value) {
  return `${formatHotelDate(value)}, ${HOTEL_CHECK_IN_TIME}`;
}

export function formatCheckOut(value) {
  return `${formatHotelDate(value)}, ${HOTEL_CHECK_OUT_TIME}`;
}

export function normalizeIndianPhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

export function formatIndianPhone(value) {
  const normalized = normalizeIndianPhone(value);
  if (!normalized) return String(value || '');
  const d = normalized.slice(3);
  return `+91 ${d.slice(0,5)} ${d.slice(5)}`;
}

export function guestAgeSummary(booking) {
  const adults = Number(booking?.adults_count || 0);
  const child7 = Number(booking?.children_7_17_count || 0);
  const childUnder7 = Number(booking?.children_under_7_count || 0);
  if (adults + child7 + childUnder7 <= 0) return `${Number(booking?.guest_count || 0)} guest(s)`;
  return `${adults} adult(s), ${child7} child(ren) 7–17, ${childUnder7} child(ren) under 7`;
}

export function publicBookingReference(booking) {
  return booking?.razorpay_payment_id || booking?.code || '';
}
