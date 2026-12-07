import { escapeHtml } from './security.js';
import { sendGuestBookingWhatsApp, sendHotelBookingWhatsAppAlert } from './msg91.js';
import { formatCheckIn, formatCheckOut, formatIndianPhone, guestAgeSummary, publicBookingReference } from './stay-rules.js';

function baseUrl() {
  return (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
}

function logNotificationFailure(label, result) {
  if (result.status === 'rejected') {
    console.error(`${label} notification failed:`, result.reason?.message || 'Unknown error');
  }
}

export async function sendBookingNotifications(booking) {
  const jobs = [];
  const labels = [];
  const receiptUrl = `${baseUrl()}/api/receipt/${booking.code}`;
  const bookingUrl = `${baseUrl()}/booking/${booking.code}`;
  const ref = publicBookingReference(booking);

  const safe = {
    ref: escapeHtml(ref),
    name: escapeHtml(booking.guest_name),
    phone: escapeHtml(formatIndianPhone(booking.guest_phone)),
    checkIn: escapeHtml(formatCheckIn(booking.check_in)),
    checkOut: escapeHtml(formatCheckOut(booking.check_out)),
    roomName: escapeHtml(booking.room_name || booking.room_type),
    roomCount: escapeHtml(booking.room_count),
    guestSummary: escapeHtml(guestAgeSummary(booking)),
    breakfast: escapeHtml(booking.breakfast_selected ? 'Breakfast included' : 'Breakfast not selected'),
    paid: escapeHtml(booking.amount_paid),
    total: escapeHtml(booking.nightly_total),
    balance: escapeHtml(Math.max(0, Number(booking.nightly_total||0)-Number(booking.amount_paid||0))),
    bookingUrl: escapeHtml(bookingUrl),
    receiptUrl: escapeHtml(receiptUrl)
  };

  if (process.env.RESEND_API_KEY && process.env.NOTIFICATION_FROM_EMAIL) {
    const recipients = [booking.guest_email].filter(Boolean);
    if (recipients.length) {
      labels.push('Guest email');
      jobs.push(fetch('https://api.resend.com/emails', {
        method:'POST',
        headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},
        body:JSON.stringify({
          from:process.env.NOTIFICATION_FROM_EMAIL,
          to:recipients,
          subject:`Hotel Greenland booking confirmed - ${safe.ref}`,
          html:`<h2>Your Hotel Greenland booking is confirmed</h2><p>Booking / Payment ID: <strong>${safe.ref}</strong></p><p>${safe.checkIn} to ${safe.checkOut} · ${safe.roomCount} ${safe.roomName} room(s)</p><p>${safe.guestSummary}</p><p>${safe.breakfast}</p><p>30% advance paid online: INR ${safe.paid}</p><p>Balance due at check-in: INR ${safe.balance}</p><p><strong>Confirmed booking and advance are non-refundable.</strong></p><p><a href="${safe.bookingUrl}">View booking</a> · <a href="${safe.receiptUrl}">Open receipt PDF</a></p>`
        })
      }).then(async response=>{if(!response.ok) throw new Error(`Resend guest email failed (${response.status}).`);return response;}));
    }

    if (process.env.HOTEL_ALERT_EMAIL) {
      labels.push('Hotel email');
      jobs.push(fetch('https://api.resend.com/emails', {
        method:'POST',
        headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},
        body:JSON.stringify({
          from:process.env.NOTIFICATION_FROM_EMAIL,
          to:[process.env.HOTEL_ALERT_EMAIL],
          subject:`New website booking ${safe.ref}`,
          html:`<h2>New confirmed booking</h2><p>${safe.name} · ${safe.phone}</p><p>Booking / Payment ID: <strong>${safe.ref}</strong></p><p>${safe.checkIn} to ${safe.checkOut}</p><p>${safe.roomCount} x ${safe.roomName} · ${safe.guestSummary}</p><p>${safe.breakfast}</p><p>Advance received INR ${safe.paid} · Total booking INR ${safe.total} · Balance at check-in INR ${safe.balance}</p><p><a href="${safe.bookingUrl}">Open booking</a></p>`
        })
      }).then(async response=>{if(!response.ok) throw new Error(`Resend hotel alert failed (${response.status}).`);return response;}));
    }
  }

  if (String(process.env.MSG91_ENABLED || '').toLowerCase() === 'true') {
    labels.push('Guest WhatsApp');jobs.push(sendGuestBookingWhatsApp(booking,{receiptUrl}));
    labels.push('Hotel/owner WhatsApp');jobs.push(sendHotelBookingWhatsAppAlert(booking));
  }

  const results=await Promise.allSettled(jobs);
  results.forEach((result,index)=>logNotificationFailure(labels[index]||'Booking',result));
}
