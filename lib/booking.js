import { sendBookingNotifications } from './notifications.js';

export async function loadBookingByCode(client, code) {
  const { rows } = await client.query(`
    SELECT b.*, b.check_in::text AS check_in, b.check_out::text AS check_out, rt.name AS room_name
    FROM bookings b
    JOIN room_types rt ON rt.id=b.room_type
    WHERE b.code=$1
  `,[code]);
  return rows[0] || null;
}

export async function confirmBooking(client, {
  orderId,
  paymentId,
  amountPaid,
  paymentStatus='captured',
  method=null,
  currency='INR',
  payload=null
}) {
  const { rows } = await client.query(`
    SELECT b.*, b.check_in::text AS check_in, b.check_out::text AS check_out, rt.name AS room_name
    FROM bookings b
    JOIN room_types rt ON rt.id=b.room_type
    WHERE b.razorpay_order_id=$1
    FOR UPDATE
  `,[orderId]);
  const booking = rows[0];
  if (!booking) return null;

  const expectedAmount = Number(booking.payment_due || 0);
  const receivedAmount = Number(amountPaid || 0);
  if (paymentStatus !== 'captured') throw new Error('Payment is not captured.');
  if (currency && currency !== 'INR') throw new Error('Unexpected payment currency.');

  // Compare in paise so decimal advances such as Rs. 472.50 / 472.82 are safe.
  if (
    !Number.isFinite(receivedAmount) ||
    Math.round(receivedAmount * 100) !== Math.round(expectedAmount * 100)
  ) {
    throw new Error('Captured payment amount does not match the booking advance.');
  }

  const alreadyConfirmed = booking.status === 'CONFIRMED';
  if (!alreadyConfirmed) {
    if (!['HOLD','PAYMENT_PENDING'].includes(booking.status)) {
      throw new Error('Booking hold is no longer active.');
    }
    if (booking.expires_at && new Date(booking.expires_at).getTime() <= Date.now()) {
      throw new Error('Booking hold expired before payment confirmation.');
    }
  }

  await client.query(`
    INSERT INTO payments(booking_id,razorpay_payment_id,razorpay_order_id,amount,status,method,payload,updated_at)
    VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,now())
    ON CONFLICT (razorpay_payment_id) DO UPDATE SET
      amount=EXCLUDED.amount,status=EXCLUDED.status,method=EXCLUDED.method,payload=EXCLUDED.payload,updated_at=now()
  `,[booking.id,paymentId,orderId,receivedAmount,paymentStatus,method,JSON.stringify(payload || {})]);

  if (!alreadyConfirmed) {
    await client.query(`
      UPDATE bookings
      SET status='CONFIRMED', amount_paid=$1, razorpay_payment_id=$2,
          confirmed_at=COALESCE(confirmed_at,now()), expires_at=NULL
      WHERE id=$3
    `,[receivedAmount,paymentId,booking.id]);
  }

  const refreshed = {
    ...booking,
    status:'CONFIRMED',
    amount_paid:receivedAmount,
    razorpay_payment_id:paymentId
  };
  return { booking: refreshed, newlyConfirmed: !alreadyConfirmed };
}

export async function notifyIfNewlyConfirmed(result) {
  if (result?.newlyConfirmed) {
    await sendBookingNotifications(result.booking).catch(()=>null);
  }
}
