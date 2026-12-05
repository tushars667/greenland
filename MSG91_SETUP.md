# MSG91 WhatsApp setup for Hotel Greenland

This integration sends at most **two MSG91 API requests per newly confirmed booking**:

1. Guest confirmation template with the PDF receipt as a **document header**.
2. One bulk hotel/owner alert template sent to all numbers in `MSG91_ALERT_NUMBERS`.

The hotel/owner alert is text-only, so the receipt PDF is fetched only for the guest message.

## Environment variables

Add these to `.env.local` for local development and later to Vercel Environment Variables:

```env
MSG91_ENABLED=false
MSG91_AUTHKEY=your-msg91-authkey
MSG91_INTEGRATED_NUMBER=91XXXXXXXXXX
MSG91_GUEST_TEMPLATE=greenland_booking_confirmed
MSG91_GUEST_TEMPLATE_LANGUAGE=en
MSG91_ALERT_TEMPLATE=greenland_new_booking_alert
MSG91_ALERT_TEMPLATE_LANGUAGE=en
MSG91_ALERT_NUMBERS=917340316302,91OWNER1,91OWNER2
```

Keep `MSG91_ENABLED=false` locally. The guest receipt attachment requires a public HTTPS `PUBLIC_BASE_URL`, so enable it after deployment.

## Template 1: guest booking confirmation

Create a WhatsApp **Utility** template named:

`greenland_booking_confirmed`

Header: **Document**

Body:

```
Hello {{1}}, your booking at Hotel Greenland Udaipur is confirmed.

Booking ID: {{2}}
Check-in: {{3}}
Check-out: {{4}}
Room: {{5}}
Guests: {{6}}
Amount paid: INR {{7}}

Your payment receipt is attached above. We look forward to hosting you.
```

The code maps:

- `header_1` = public PDF receipt URL
- `body_1` = guest name
- `body_2` = booking ID
- `body_3` = check-in
- `body_4` = check-out
- `body_5` = room count + room category
- `body_6` = guests
- `body_7` = amount paid

## Template 2: hotel / owner booking alert

Create a WhatsApp **Utility** template named:

`greenland_new_booking_alert`

Body:

```
New website booking confirmed.

Booking ID: {{1}}
Guest: {{2}}
Phone: {{3}}
Check-in: {{4}}
Check-out: {{5}}
Room: {{6}}
Guests: {{7}}
Paid: INR {{8}}
```

The same alert is sent to every valid number in `MSG91_ALERT_NUMBERS` using one bulk API request.

## Production enablement

After deployment:

```env
PUBLIC_BASE_URL=https://greenlandudaipur.com
MSG91_ENABLED=true
```

Do not put `MSG91_AUTHKEY` in GitHub or frontend code.

## Template review sample values

For the guest template sample content, use dummy values such as:

- `{{1}}` = Tushar Sharma
- `{{2}}` = GL-ABC123
- `{{3}}` = 7th December 2026, 11:00 AM
- `{{4}}` = 8th December 2026, 11:00 AM
- `{{5}}` = 1 x Deluxe
- `{{6}}` = 2
- `{{7}}` = 1500

For the hotel/owner alert, check-in and check-out use the same 11:00 AM format.
