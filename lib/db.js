import { Pool, neonConfig } from '@neondatabase/serverless';
import ws from 'ws';

neonConfig.webSocketConstructor = ws;

let schemaReady = false;

export function requireDatabaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');
}

export async function withClient(fn) {
  requireDatabaseUrl();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
    await pool.end();
  }
}

export async function ensureSchema(client) {
  if (schemaReady) return;

  await client.query(`
    CREATE TABLE IF NOT EXISTS room_types (
      id text PRIMARY KEY,
      name text NOT NULL,
      total_rooms integer NOT NULL CHECK (total_rooms >= 0),
      default_price integer NOT NULL CHECK (default_price >= 0),
      default_extra_guest_price integer NOT NULL CHECK (default_extra_guest_price >= 0),
      max_guests_per_room integer NOT NULL DEFAULT 3,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS inventory_overrides (
      stay_date date NOT NULL,
      room_type text NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
      inventory_cap integer NOT NULL CHECK (inventory_cap >= 0),
      nightly_price integer NOT NULL CHECK (nightly_price >= 0),
      extra_guest_price integer NOT NULL CHECK (extra_guest_price >= 0),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (stay_date, room_type)
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key text PRIMARY KEY,
      value text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS bookings (
      id uuid PRIMARY KEY,
      code text UNIQUE NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      check_in date NOT NULL,
      check_out date NOT NULL,
      room_type text NOT NULL REFERENCES room_types(id),
      room_count integer NOT NULL CHECK (room_count > 0),
      guest_count integer NOT NULL CHECK (guest_count > 0),
      extra_guest_count integer NOT NULL DEFAULT 0 CHECK (extra_guest_count >= 0),
      guest_name text NOT NULL,
      guest_phone text NOT NULL,
      guest_email text,
      nightly_total numeric(12,2) NOT NULL CHECK (nightly_total >= 0),
      payment_mode text NOT NULL CHECK (payment_mode IN ('advance','full')),
      payment_due numeric(12,2) NOT NULL CHECK (payment_due >= 0),
      amount_paid numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
      status text NOT NULL CHECK (status IN ('HOLD','PAYMENT_PENDING','CONFIRMED','EXPIRED','CANCELLED')),
      expires_at timestamptz,
      razorpay_order_id text UNIQUE,
      razorpay_payment_id text,
      confirmed_at timestamptz,
      notes text
    )
  `);

  await client.query(`
    ALTER TABLE bookings
      ALTER COLUMN nightly_total TYPE numeric(12,2) USING nightly_total::numeric,
      ALTER COLUMN payment_due TYPE numeric(12,2) USING payment_due::numeric,
      ALTER COLUMN amount_paid TYPE numeric(12,2) USING amount_paid::numeric
  `);

  await client.query(`
    ALTER TABLE bookings
      ADD COLUMN IF NOT EXISTS adults_count integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS children_7_17_count integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS children_under_7_count integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS breakfast_selected boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS breakfast_unit_price integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS breakfast_total numeric(12,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
      ADD COLUMN IF NOT EXISTS room_subtotal numeric(12,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS gst_rate numeric(5,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS gst_amount numeric(12,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS advance_percent numeric(5,2) NOT NULL DEFAULT 100
  `);

  await client.query(`
    ALTER TABLE bookings
      ALTER COLUMN breakfast_total TYPE numeric(12,2) USING breakfast_total::numeric
  `);

  await client.query(`
    UPDATE bookings
    SET adults_count=guest_count
    WHERE adults_count=0 AND children_7_17_count=0 AND children_under_7_count=0
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS bookings_availability_idx
      ON bookings(room_type, check_in, check_out, status)
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id bigserial PRIMARY KEY,
      booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      razorpay_payment_id text UNIQUE,
      razorpay_order_id text,
      amount numeric(12,2) NOT NULL DEFAULT 0,
      status text NOT NULL,
      method text,
      payload jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await client.query(`
    ALTER TABLE payments
      ALTER COLUMN amount TYPE numeric(12,2) USING amount::numeric
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS webhook_events (
      event_id text PRIMARY KEY,
      event_type text,
      payload jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS rate_limits (
      action text NOT NULL,
      key_hash text NOT NULL,
      window_start timestamptz NOT NULL,
      hits integer NOT NULL DEFAULT 0 CHECK (hits >= 0),
      PRIMARY KEY (action,key_hash,window_start)
    )
  `);

  await client.query(`
    DELETE FROM rate_limits
    WHERE window_start < now() - interval '7 days'
  `);

  await client.query(`
    INSERT INTO room_types(id,name,total_rooms,default_price,default_extra_guest_price,max_guests_per_room)
    VALUES
      ('deluxe','Deluxe',20,1500,0,3),
      ('super_deluxe','Super Deluxe',4,2500,0,3)
    ON CONFLICT (id) DO NOTHING
  `);

  await client.query(`
    INSERT INTO app_settings(key,value)
    VALUES ('breakfast_price_per_person','0')
    ON CONFLICT (key) DO NOTHING
  `);

  schemaReady = true;
}

export async function expireOldHolds(client) {
  await client.query(`
    UPDATE bookings
    SET status='EXPIRED'
    WHERE status IN ('HOLD','PAYMENT_PENDING') AND expires_at IS NOT NULL AND expires_at <= now()
  `);
}
