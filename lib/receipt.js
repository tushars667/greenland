import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatCheckIn, formatCheckOut, formatIndianPhone, guestAgeSummary, publicBookingReference } from './stay-rules.js';

const money = value => `Rs. ${Number(value || 0).toLocaleString('en-IN')}`;

export async function createReceiptPdf(booking) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const green = rgb(0.07,0.25,0.23);
  const muted = rgb(0.40,0.45,0.43);

  page.drawRectangle({ x:0, y:730, width:595.28, height:112, color:green });
  page.drawText('HOTEL GREENLAND UDAIPUR', { x:48, y:790, size:22, font:bold, color:rgb(1,1,1) });
  page.drawText('Booking Confirmation / Payment Receipt', { x:48, y:766, size:11, font:regular, color:rgb(.9,.93,.92) });

  let y=700;
  const row=(label,value)=>{
    page.drawText(label,{x:48,y,size:10,font:bold,color:muted});
    page.drawText(String(value ?? '-'),{x:210,y,size:11,font:regular,color:rgb(.08,.13,.12)});
    y-=28;
  };

  row('Booking / Payment ID', publicBookingReference(booking));
  if (booking.razorpay_payment_id) row('Internal reference', booking.code);
  row('Guest', booking.guest_name);
  row('Phone', formatIndianPhone(booking.guest_phone));
  row('Email', booking.guest_email || '-');
  row('Room', `${booking.room_count} x ${booking.room_name || booking.room_type}`);
  row('Guests', guestAgeSummary(booking));
  row('Check-in', formatCheckIn(booking.check_in));
  row('Check-out', formatCheckOut(booking.check_out));
  row('Breakfast', booking.breakfast_selected ? `Included - ${money(booking.breakfast_total)}` : 'Not selected');
  row('Booking total', money(booking.nightly_total));
  row('Amount paid', money(booking.amount_paid));
  row('Balance due', money(Math.max(0, Number(booking.nightly_total)-Number(booking.amount_paid))));
  row('Status', booking.status);
  row('Cancellation', 'Non-refundable');

  y-=4;
  page.drawLine({start:{x:48,y},end:{x:547,y},thickness:1,color:rgb(.86,.88,.87)});
  y-=28;
  page.drawText('Hotel Greenland Udaipur', {x:48,y,size:12,font:bold,color:green});
  y-=20;
  page.drawText('Sector 6, near Jaadav Nursery, Hiran Magri, Udaipur, Rajasthan 313002', {x:48,y,size:9.5,font:regular,color:muted});
  y-=17;
  page.drawText('+91 73403 16302  |  hotelgreenlandudaipur@gmail.com', {x:48,y,size:9.5,font:regular,color:muted});
  y-=28;
  page.drawText('Check-in 12:00 PM | Check-out 10:00 AM | Confirmed website bookings are non-refundable.', {x:48,y,size:8.5,font:regular,color:muted});

  return pdf.save();
}
