import { getMsg91Diagnostics } from '../../../lib/msg91.js';

export async function GET() {
  return Response.json({
    ok:true,
    databaseConfigured:Boolean(process.env.DATABASE_URL),
    razorpayConfigured:Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    webhookConfigured:Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
    msg91:getMsg91Diagnostics()
  });
}