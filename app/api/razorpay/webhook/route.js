import crypto from 'crypto';
import { withClient, ensureSchema } from '../../../../lib/db.js';
import { verifyWebhookSignature } from '../../../../lib/razorpay.js';
import { confirmBooking, notifyIfNewlyConfirmed } from '../../../../lib/booking.js';

export const runtime='nodejs';

export async function POST(request){
  const raw=await request.text();
  try{
    const signature=request.headers.get('x-razorpay-signature') || '';
    if(!verifyWebhookSignature(raw,signature)) return new Response('Invalid signature',{status:400});
    const payload=JSON.parse(raw);
    const eventId=request.headers.get('x-razorpay-event-id') || crypto.createHash('sha256').update(raw).digest('hex');

    let confirmation=null;
    await withClient(async client=>{
      await ensureSchema(client);
      await client.query('BEGIN');
      try{
        const inserted=await client.query(`
          INSERT INTO webhook_events(event_id,event_type,payload)
          VALUES($1,$2,$3::jsonb)
          ON CONFLICT(event_id) DO NOTHING
          RETURNING event_id
        `,[eventId,payload.event || null,raw]);
        if(!inserted.rows.length){ await client.query('COMMIT'); return; }

        const payment=payload?.payload?.payment?.entity;
        const order=payload?.payload?.order?.entity;
        if((payload.event==='payment.captured' || payload.event==='order.paid') && payment?.order_id){
          confirmation=await confirmBooking(client,{
            orderId:payment.order_id,
            paymentId:payment.id,
            amountPaid:Number(payment.amount || order?.amount_paid || 0)/100,
            paymentStatus:payment.status || 'captured',
            method:payment.method || null,
            currency:payment.currency || order?.currency || 'INR',
            payload
          });
        }
        await client.query('COMMIT');
      }catch(e){await client.query('ROLLBACK');throw e;}
    });

    await notifyIfNewlyConfirmed(confirmation);
    return new Response('ok',{status:200});
  }catch(error){
    console.error('Razorpay webhook error',error);
    return new Response('Webhook processing failed',{status:500});
  }
}
