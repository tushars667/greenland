import { withClient, ensureSchema } from '../../../../lib/db.js';
import { verifyCheckoutSignature, fetchRazorpayPayment } from '../../../../lib/razorpay.js';
import { confirmBooking, notifyIfNewlyConfirmed } from '../../../../lib/booking.js';
import { assertJsonRequest, assertSameOrigin, enforceRateLimit, safeApiError } from '../../../../lib/security.js';

export const runtime='nodejs';

export async function POST(request){
  try{
    assertSameOrigin(request);
    assertJsonRequest(request);
    const body=await request.json();

    await withClient(async client=>{
      await ensureSchema(client);
      await enforceRateLimit(client, request, {
        action:'payment-verify', limit:30, windowSeconds:15*60,
        message:'Too many payment verification attempts. Please wait a few minutes and try again.'
      });
    });

    if(!verifyCheckoutSignature({orderId:body.razorpay_order_id,paymentId:body.razorpay_payment_id,signature:body.razorpay_signature})){
      return Response.json({error:'Payment signature verification failed.'},{status:400,headers:{'Cache-Control':'no-store'}});
    }
    const payment=await fetchRazorpayPayment(body.razorpay_payment_id);
    if(payment.order_id!==body.razorpay_order_id) throw new Error('Payment order mismatch.');

    let result;
    if(payment.status==='captured'){
      result=await withClient(async client=>{
        await ensureSchema(client);
        await client.query('BEGIN');
        try{
          const value=await confirmBooking(client,{
            orderId:payment.order_id,
            paymentId:payment.id,
            amountPaid:Number(payment.amount)/100,
            paymentStatus:payment.status,
            method:payment.method,
            currency:payment.currency,
            payload:payment
          });
          if(!value?.booking) throw new Error('No booking is associated with this Razorpay order.');
          if(body.bookingCode && body.bookingCode!==value.booking.code) throw new Error('Booking reference mismatch.');
          await client.query('COMMIT');
          return value;
        }catch(e){await client.query('ROLLBACK');throw e;}
      });
      await notifyIfNewlyConfirmed(result);
    }else{
      await withClient(async client=>{
        await ensureSchema(client);
        await client.query("UPDATE bookings SET status='PAYMENT_PENDING',expires_at=now()+interval '20 minutes' WHERE razorpay_order_id=$1 AND status='HOLD'",[payment.order_id]);
      });
    }

    return Response.json({ok:true,status:payment.status,bookingCode:result?.booking?.code || body.bookingCode},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    const safe=safeApiError(error,'Could not verify payment right now.',400);
    return Response.json({error:safe.message},{status:safe.status,headers:{'Cache-Control':'no-store'}});
  }
}
