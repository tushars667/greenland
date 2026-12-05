# Hotel Greenland Udaipur - Direct Booking V1

This project keeps the existing Hotel Greenland brochure website and adds:

- `/book` - overnight-only public booking flow
- `/admin` - simple password-protected availability/pricing admin
- Neon Postgres for inventory, rates, holds, bookings and payments
- Razorpay Orders + Checkout + signature verification + webhook confirmation
- Date-wise Deluxe (20) and Super Deluxe (4) availability
- Date-wise 1-2 guest price and 3rd-guest surcharge
- 3 guests maximum per room
- 15-minute inventory hold while the guest pays
- Advance or full payment
- PDF receipt endpoint
- Optional Resend email notifications
- Optional WhatsApp Cloud API template notifications

The existing static site is kept under `public/` and `/` internally rewrites to `public/index.html`.

## 1. Local setup

Requirements: Node.js 20.9+

```bash
npm install
copy .env.example .env.local
npm run dev
```

Open:

- `http://localhost:3000/`
- `http://localhost:3000/book`
- `http://localhost:3000/admin`

## 2. Neon

Create a Neon Postgres database (or install Neon from the Vercel Marketplace) and copy its connection string to:

```env
DATABASE_URL=postgresql://...
```

There is no manual migration step in V1. The app creates its small schema automatically on the first database-backed request.

Initial defaults:

- Deluxe: 20 rooms, Rs 1500, 3rd guest surcharge starts at Rs 0 (set your real amount in Admin)
- Super Deluxe: 4 rooms, Rs 2500, 3rd guest surcharge starts at Rs 0 (set your real amount in Admin)
- Advance: 20%

All prices can be changed in `/admin`. Date-specific values override defaults.

## 3. Admin

Set:

```env
ADMIN_PASSWORD=your-strong-admin-password
ADMIN_SESSION_SECRET=a-long-random-secret-at-least-32-characters
```

The admin session is an HttpOnly signed 24-hour cookie.

## 4. Razorpay - test mode first

Add Test Mode credentials:

```env
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

Do not commit these values to GitHub.

In Razorpay Dashboard configure the webhook URL:

```text
https://YOUR-DOMAIN/api/razorpay/webhook
```

Use the same value you configured as `RAZORPAY_WEBHOOK_SECRET` and enable at least:

- `payment.captured`
- `order.paid`

The application verifies both checkout signatures and webhook HMAC signatures. Webhook processing is idempotent.

## 5. Public URL

Set the deployment URL:

```env
PUBLIC_BASE_URL=https://your-domain.com
```

This is used in receipt/notification links.

## 6. Optional email

V1 supports Resend without requiring it for booking:

```env
RESEND_API_KEY=...
NOTIFICATION_FROM_EMAIL=Hotel Greenland <bookings@yourdomain.com>
HOTEL_ALERT_EMAIL=hotelgreenlandudaipur@gmail.com
```

Confirmed bookings can email the guest and alert the hotel.

## 7. Optional WhatsApp

WhatsApp Business Cloud API messages initiated by the hotel normally require an approved utility template. Configure:

```env
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_ACCESS_TOKEN=...
WHATSAPP_TEMPLATE_NAME=hotel_booking_confirmed
WHATSAPP_TEMPLATE_LANGUAGE=en
```

The example expects a template body with six parameters, in this order:

1. Guest name
2. Booking code
3. Check-in
4. Check-out
5. Paid amount
6. Booking URL

You can leave all WhatsApp env vars blank while testing payments.

## 8. Vercel deploy

Push this folder to GitHub, import the repo in Vercel, add the environment variables under Project Settings -> Environment Variables, then deploy.

No Railway/VPS/always-running server is required. Next.js Route Handlers run as Vercel functions and Neon stores the persistent data.

## Inventory behavior

Admin edits the *final available rooms* they want the website to offer on each date. The backend converts that to an inventory cap after accounting for bookings already held/confirmed.

Website availability = date inventory cap - active website bookings/holds.

Payment checkout places a 15-minute HOLD. Abandoned holds expire automatically on later requests. Confirmed bookings keep inventory reduced until their checkout date.

## Important production checklist

- Test the whole flow with Razorpay Test Mode first.
- Change `PUBLIC_BASE_URL` to the real domain.
- Use a strong admin password and random session secret.
- Configure the Razorpay webhook before switching to live keys.
- Never put `RAZORPAY_KEY_SECRET`, webhook secret, admin password, database URL, or WhatsApp access token in client code/GitHub.
