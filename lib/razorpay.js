import crypto from 'crypto';

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error('Razorpay keys are not configured');
  return { keyId, keySecret };
}

export async function createRazorpayOrder({ amountRupees, receipt, notes }) {
  const { keyId, keySecret } = credentials();
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      amount: Math.round(amountRupees * 100),
      currency: 'INR',
      receipt: receipt.slice(0,40),
      notes
    }),
    cache: 'no-store'
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.description || 'Razorpay order creation failed');
  const expectedAmount = Math.round(amountRupees * 100);
  if (Number(data.amount) !== expectedAmount) throw new Error('Razorpay order amount mismatch.');
  return { ...data, keyId };
}

export function verifyCheckoutSignature({ orderId, paymentId, signature }) {
  const { keySecret } = credentials();
  const generated = crypto.createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  if (!signature || signature.length !== generated.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(generated));
}

export function verifyWebhookSignature(rawBody, signature) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) throw new Error('RAZORPAY_WEBHOOK_SECRET is not configured');
  const generated = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  if (!signature || signature.length !== generated.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(generated));
}

export async function fetchRazorpayPayment(paymentId) {
  const { keyId, keySecret } = credentials();
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Basic ${auth}` },
    cache: 'no-store'
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.description || 'Could not verify payment with Razorpay');
  return data;
}
