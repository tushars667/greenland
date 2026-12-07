import { withClient, ensureSchema } from '../../../lib/db.js';
import { loadBookingByCode } from '../../../lib/booking.js';
import { formatCheckIn, formatCheckOut, guestAgeSummary, publicBookingReference } from '../../../lib/stay-rules.js';
const money=n=>`₹${Number(n||0).toLocaleString('en-IN')}`;
export const dynamic='force-dynamic';

export default async function BookingPage({params}){
  const {code}=await params;
  let booking=null,error='';
  try{booking=await withClient(async client=>{await ensureSchema(client);return loadBookingByCode(client,code)})}catch(e){error=e.message}
  if(error) return <div className="shell"><div className="receipt-page"><div className="error">{error}</div></div></div>;
  if(!booking) return <div className="shell"><div className="receipt-page"><h2>Booking not found</h2></div></div>;

  const bookingTotal=Number(booking.nightly_total||0);
  const advancePaid=Number(booking.amount_paid||0);
  const balance=Math.max(0,Math.round((bookingTotal-advancePaid+Number.EPSILON)*100)/100);
  const publicRef=publicBookingReference(booking);

  return <div className="shell"><div className="receipt-page">
    <img className="receipt-logo" src="/assets/original-logo-card.webp" alt="Greenland"/>
    <div className="eyebrow" style={{marginTop:18}}>Booking {booking.status==='CONFIRMED'?'confirmed':booking.status.toLowerCase()}</div>
    <h1 style={{fontSize:'3rem'}}>Thank you, {booking.guest_name}.</h1>
    {booking.status==='CONFIRMED'?<div className="success">Your payment has been verified and the booking is confirmed.</div>:<div className="notice">Payment is still being confirmed. Razorpay webhook confirmation can arrive shortly.</div>}

    <div className="receipt-grid">
      <div><div className="muted">Booking / Payment ID</div><strong>{publicRef}</strong>{booking.razorpay_payment_id&&<div className="muted" style={{fontSize:11,marginTop:3}}>Internal ref: {booking.code}</div>}</div>
      <div><div className="muted">Room</div><strong>{booking.room_count} × {booking.room_name}</strong></div>
      <div><div className="muted">Check-in</div><strong>{formatCheckIn(booking.check_in)}</strong></div>
      <div><div className="muted">Check-out</div><strong>{formatCheckOut(booking.check_out)}</strong></div>
      <div><div className="muted">Guests</div><strong>{guestAgeSummary(booking)}</strong></div>
      <div><div className="muted">Breakfast</div><strong>{booking.breakfast_selected?`Included · ${money(booking.breakfast_total)}`:'Not selected'}</strong></div>
      <div><div className="muted">Room charges before GST</div><strong>{money(booking.room_subtotal||0)}</strong></div>
      <div><div className="muted">GST @ {Number(booking.gst_rate||0)}%</div><strong>{money(booking.gst_amount||0)}</strong></div>
      <div><div className="muted">Booking total</div><strong>{money(bookingTotal)}</strong></div>
      <div><div className="muted">Advance paid online ({Number(booking.advance_percent||30)}%)</div><strong>{money(advancePaid)}</strong></div>
      <div><div className="muted">Balance due at check-in</div><strong>{money(balance)}</strong></div>
      <div><div className="muted">Payment plan</div><strong>30% advance · 70% at check-in</strong></div>
      <div><div className="muted">Cancellation</div><strong>Non-refundable</strong></div>
    </div>

    <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
      <a className="btn" href={`/api/receipt/${booking.code}`} target="_blank">Open PDF receipt</a>
      <a className="btn secondary" href="https://maps.app.goo.gl/9gtyy8QD2GyW3QUWA" target="_blank">Get directions</a>
      <a className="btn ghost" href="tel:+917340316302">Call hotel</a>
    </div>
    <p className="muted" style={{marginTop:22}}>Hotel Greenland Udaipur · Sector 6, near Jaadav Nursery, Hiran Magri · +91 73403 16302</p>
  </div></div>
}
