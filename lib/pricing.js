import { clientError } from './security.js';

function parseDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function validateStay({ checkIn, checkOut, rooms, guests }) {
  const start = parseDateOnly(checkIn);
  const end = parseDateOnly(checkOut);
  const roomCount = Number(rooms);
  const guestCount = Number(guests);

  if (!start || !end || end <= start) throw clientError('Choose a valid check-in and check-out date.');
  const indiaToday = new Date(Date.now() + 330 * 60000).toISOString().slice(0,10);
  if (checkIn < indiaToday) throw clientError('Check-in cannot be in the past.');
  const nights = Math.round((end - start) / 86400000);
  if (nights < 1 || nights > 30) throw clientError('Bookings must be between 1 and 30 nights.');
  if (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > 10) throw clientError('Choose between 1 and 10 rooms.');
  if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > 30) throw clientError('Choose between 1 and 30 guests.');
  if (guestCount > roomCount * 3) throw clientError('Maximum occupancy is 3 guests per room.');

  return {
    checkIn,
    checkOut,
    roomCount,
    guestCount,
    extraGuestCount: Math.max(0, guestCount - roomCount * 2),
    nights
  };
}

export async function getBreakfastPrice(client) {
  const { rows } = await client.query(`SELECT value FROM app_settings WHERE key='breakfast_price_per_person'`);
  const value = Number(rows[0]?.value || 0);
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

export async function quoteRoom(client, input, { lock = false } = {}) {
  const stay = validateStay(input);
  const roomType = input.roomType;
  if (!['deluxe','super_deluxe'].includes(roomType)) throw clientError('Invalid room type.');

  if (lock) {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`greenland-booking:${roomType}`]);
  }

  const { rows: roomRows } = await client.query('SELECT * FROM room_types WHERE id=$1', [roomType]);
  const room = roomRows[0];
  if (!room) throw clientError('Room category is not configured.');

  const { rows } = await client.query(`
    WITH dates AS (
      SELECT generate_series($1::date, $2::date - interval '1 day', interval '1 day')::date AS stay_date
    ), booked AS (
      SELECT d.stay_date,
             COALESCE(SUM(b.room_count) FILTER (WHERE b.id IS NOT NULL),0)::int AS booked
      FROM dates d
      LEFT JOIN bookings b
        ON b.room_type=$3
       AND b.check_in <= d.stay_date
       AND b.check_out > d.stay_date
       AND (
         b.status='CONFIRMED'
         OR (b.status='HOLD' AND b.expires_at > now())
         OR (b.status='PAYMENT_PENDING' AND b.expires_at > now())
       )
      GROUP BY d.stay_date
    )
    SELECT
      d.stay_date::text,
      COALESCE(o.inventory_cap, rt.total_rooms)::int AS inventory_cap,
      booked.booked::int AS booked,
      (COALESCE(o.inventory_cap, rt.total_rooms) - booked.booked)::int AS available,
      COALESCE(o.nightly_price, rt.default_price)::int AS nightly_price,
      COALESCE(o.extra_guest_price, rt.default_extra_guest_price)::int AS extra_guest_price
    FROM dates d
    CROSS JOIN room_types rt
    LEFT JOIN inventory_overrides o
      ON o.stay_date=d.stay_date AND o.room_type=rt.id
    JOIN booked ON booked.stay_date=d.stay_date
    WHERE rt.id=$3
    ORDER BY d.stay_date
  `, [stay.checkIn, stay.checkOut, roomType]);

  if (!rows.length) throw clientError('No stay dates were generated.');

  const minAvailable = Math.min(...rows.map(r => Number(r.available)));
  const nights = rows.map(r => {
    const base = Number(r.nightly_price) * stay.roomCount;
    const extra = Number(r.extra_guest_price) * stay.extraGuestCount;
    return {
      date: String(r.stay_date).slice(0,10),
      available: Number(r.available),
      price: Number(r.nightly_price),
      extraGuestPrice: Number(r.extra_guest_price),
      lineTotal: base + extra
    };
  });

  const total = nights.reduce((sum, n) => sum + n.lineTotal, 0);

  return {
    roomType,
    roomName: room.name,
    roomCount: stay.roomCount,
    guestCount: stay.guestCount,
    extraGuestCount: stay.extraGuestCount,
    nightCount: stay.nights,
    minAvailable,
    available: minAvailable >= stay.roomCount,
    total,
    nights
  };
}
