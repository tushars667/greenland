import crypto from 'crypto';
import { withClient, ensureSchema, expireOldHolds } from '../../../../lib/db.js';
import { quoteRoom, getBreakfastPrice } from '../../../../lib/pricing.js';
import { createRazorpayOrder } from '../../../../lib/razorpay.js';
import { assertJsonRequest, assertSameOrigin, cleanText, clientError, enforceRateLimit, safeApiError } from '../../../../lib/security.js';
import { normalizeIndianPhone } from '../../../../lib/stay-rules.js';

export const runtime = 'nodejs';

function makeCode(){ return `GL-${crypto.randomBytes(10).toString('hex').toUpperCase()}`; }

export async function POST(request) {
  let bookingId=null;
  try {
    assertSameOrigin(request);
    assertJsonRequest(request);
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      throw new Error('Razorpay is not configured yet.');
    }

    const body = await request.json();
    const guestName=cleanText(body.guestName,100);
    const rawGuestPhone=cleanText(body.guestPhone,30);
    const guestPhone=normalizeIndianPhone(rawGuestPhone);
    const guestEmail=cleanText(body.guestEmail,160).toLowerCase();
    const notes=cleanText(body.notes,500);

    if (guestName.length < 2) throw clientError('Enter the guest name.');
    if (!guestPhone) throw clientError('Enter a valid 10-digit Indian mobile number.');
    if (!guestEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) throw clientError('A valid email address is required.');

    const adults=Number(body.adults);
    const children7to17=Number(body.children7to17);
    const childrenUnder7=Number(body.childrenUnder7);
    const declaredGuests=Number(body.guests);

    if(!Number.isInteger(adults)||adults<1) throw clientError('At least one adult guest aged 18+ is required.');
    if([children7to17,childrenUnder7].some(n=>!Number.isInteger(n)||n<0)) throw clientError('Guest age counts are invalid.');
    if(adults+children7to17+childrenUnder7!==declaredGuests) throw clientError('Guest age-group totals must match the selected guest count.');
    if(body.termsAccepted!==true) throw clientError('Booking terms must be accepted before payment.');

    const breakfastSelected=body.breakfast===true;
    const code=makeCode();
    bookingId=crypto.randomUUID();

    const created = await withClient(async client => {
      await ensureSchema(client);
      await enforceRateLimit(client, request, {
        action:'booking-create-ip', limit:6, windowSeconds:15*60,
        message:'Too many booking attempts. Please wait a few minutes and try again.'
      });
      await enforceRateLimit(client, request, {
        action:'booking-create-phone', limit:4, windowSeconds:15*60, identity:guestPhone,
        message:'Too many booking attempts for this phone number. Please wait a few minutes and try again.'
      });

      await client.query('BEGIN');
      try {
        await expireOldHolds(client);
        const quote = await quoteRoom(client,{
          checkIn:body.checkIn,
          checkOut:body.checkOut,
          rooms:Number(body.rooms),
          guests:declaredGuests,
          roomType:body.roomType
        },{lock:true});

        if (!quote.available) throw clientError('Those rooms have just sold out. Please search again.');

        const breakfastUnitPrice=await getBreakfastPrice(client);
        const breakfastTotal=breakfastSelected ? breakfastUnitPrice*quote.guestCount*quote.nightCount : 0;
        const paymentDue=quote.total+breakfastTotal;

        if (!Number.isInteger(paymentDue) || paymentDue <= 0) throw new Error('Invalid server-calculated payment amount.');

        await client.query(`
          INSERT INTO bookings(
            id,code,check_in,check_out,room_type,room_count,guest_count,extra_guest_count,
            guest_name,guest_phone,guest_email,nightly_total,payment_mode,payment_due,status,expires_at,notes,
            adults_count,children_7_17_count,children_under_7_count,
            breakfast_selected,breakfast_unit_price,breakfast_total,terms_accepted_at
          ) VALUES(
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'full',$13,'HOLD',now()+interval '20 minutes',$14,
            $15,$16,$17,$18,$19,$20,now()
          )
        `,[
          bookingId,code,body.checkIn,body.checkOut,body.roomType,quote.roomCount,quote.guestCount,quote.extraGuestCount,
          guestName,guestPhone,guestEmail,paymentDue,paymentDue,notes||null,
          adults,children7to17,childrenUnder7,breakfastSelected,breakfastUnitPrice,breakfastTotal
        ]);

        await client.query('COMMIT');
        return {
          quote:{...quote,roomTotal:quote.total,breakfastSelected,breakfastUnitPrice,breakfastTotal,total:paymentDue},
          paymentDue
        };
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      }
    });

    let order;
    try {
      order=await createRazorpayOrder({
        amountRupees:created.paymentDue,
        receipt:code,
        notes:{
          booking_code:code,
          room_type:body.roomType,
          check_in:body.checkIn,
          check_out:body.checkOut,
          breakfast:breakfastSelected?'yes':'no'
        }
      });
    } catch (e) {
      await withClient(async client=>{
        await ensureSchema(client);
        await client.query("UPDATE bookings SET status='EXPIRED',expires_at=now() WHERE id=$1 AND status='HOLD'",[bookingId]);
      });
      throw e;
    }

    await withClient(async client=>{
      await ensureSchema(client);
      await client.query("UPDATE bookings SET razorpay_order_id=$1,status='HOLD' WHERE id=$2",[order.id,bookingId]);
    });

    return Response.json({
      bookingCode:code,
      orderId:order.id,
      razorpayKeyId:order.keyId,
      amountRupees:created.paymentDue,
      amountPaise:order.amount,
      currency:'INR',
      quote:created.quote,
      holdMinutes:20,
      guest:{name:guestName,phone:guestPhone,email:guestEmail}
    },{headers:{'Cache-Control':'no-store'}});
  } catch (error) {
    const safe=safeApiError(error,'Could not create booking right now.',500);
    return Response.json({ error:safe.message }, { status:safe.status, headers:{'Cache-Control':'no-store'} });
  }
}
