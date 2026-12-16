import crypto from 'crypto';
import { withClient } from './db.js';

let staffSchemaReady=false;
let lastStaffPruneAt=0;

export const STAFF_RETENTION_DAYS=10;
export const STAFF_FUTURE_DAYS=30;

export const HOTEL_ROOMS=[
  '101','102','103','104','105','106','107','108',
  '201','202','203','204','205','206','207','208',
  '301','302','303','304','305','306','307','308'
];

export function validWorkDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

export function validRoom(roomNo) {
  return HOTEL_ROOMS.includes(String(roomNo || ''));
}

/*
  Operational day rolls at 07:00 IST instead of midnight.
  IST = UTC+05:30; shifting the current instant by -01:30 before taking
  the UTC date gives the desired hotel work date.
*/
export function hotelWorkDateString(value=new Date()) {
  return new Date(value.getTime()-90*60*1000).toISOString().slice(0,10);
}

function shiftYmd(ymd,days) {
  const [y,m,d]=String(ymd).split('-').map(Number);
  const value=new Date(Date.UTC(y,m-1,d+days));
  return value.toISOString().slice(0,10);
}

export function staffHistoryBounds() {
  const operationalDate=hotelWorkDateString();
  const min=shiftYmd(operationalDate,-(STAFF_RETENTION_DAYS-1));
  const max=shiftYmd(operationalDate,STAFF_FUTURE_DAYS);

  return {
    min,
    max,
    days:STAFF_RETENTION_DAYS,
    futureDays:STAFF_FUTURE_DAYS,
    operationalDate
  };
}

export function validStaffHistoryDate(value) {
  const date=String(value || '');
  if(!validWorkDate(date)) return false;

  const {min,max}=staffHistoryBounds();
  return date>=min && date<=max;
}

export async function ensureStaffSchema(client) {
  if(staffSchemaReady) return;

  await client.query(`
    CREATE TABLE IF NOT EXISTS staff_room_day (
      work_date date NOT NULL,
      room_no text NOT NULL,
      status text CHECK (status IN ('HR','NIGHT','CO')),
      serial_no text,
      late_checkin boolean NOT NULL DEFAULT false,
      late_checkin_serial_no text,
      late_checkout boolean NOT NULL DEFAULT false,
      updated_by text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(work_date,room_no)
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS staff_booking_notes (
      work_date date NOT NULL,
      category text NOT NULL CHECK (category IN ('deluxe','super_deluxe')),
      slot integer NOT NULL CHECK (slot BETWEEN 1 AND 20),
      guest_name text NOT NULL DEFAULT '',
      guest_count integer,
      room_no text,
      updated_by text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(work_date,category,slot)
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS staff_expenses (
      work_date date NOT NULL,
      slot integer NOT NULL CHECK (slot BETWEEN 1 AND 30),
      note text NOT NULL DEFAULT '',
      amount numeric(12,2),
      updated_by text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(work_date,slot)
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS staff_daily_meta (
      work_date date PRIMARY KEY,
      beer_king integer NOT NULL DEFAULT 0 CHECK (beer_king BETWEEN 0 AND 999),
      beer_tuborg integer NOT NULL DEFAULT 0 CHECK (beer_tuborg BETWEEN 0 AND 999),
      beer_budweiser integer NOT NULL DEFAULT 0 CHECK (beer_budweiser BETWEEN 0 AND 999),
      start_room text,
      continue_room text,
      updated_by text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS staff_audit_logs (
      id uuid PRIMARY KEY,
      created_at timestamptz NOT NULL DEFAULT now(),
      user_key text NOT NULL,
      user_name text NOT NULL,
      user_role text NOT NULL,
      action text NOT NULL,
      entity_type text,
      entity_key text,
      work_date date,
      before_data jsonb,
      after_data jsonb,
      reversible boolean NOT NULL DEFAULT false,
      undone_at timestamptz,
      undone_by text,
      ip text,
      user_agent text
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS staff_login_rate_limits (
      key_hash text NOT NULL,
      window_start timestamptz NOT NULL,
      hits integer NOT NULL DEFAULT 0 CHECK (hits >= 0),
      PRIMARY KEY(key_hash,window_start)
    )
  `);

  // Existing tables remain intact; these are idempotent compatibility checks.
  await client.query(`ALTER TABLE staff_room_day ALTER COLUMN status DROP NOT NULL`);
  await client.query(`ALTER TABLE staff_room_day ADD COLUMN IF NOT EXISTS late_checkin boolean NOT NULL DEFAULT false`);
  await client.query(`ALTER TABLE staff_room_day ADD COLUMN IF NOT EXISTS late_checkin_serial_no text`);
  await client.query(`ALTER TABLE staff_room_day ADD COLUMN IF NOT EXISTS late_checkout boolean NOT NULL DEFAULT false`);
  await client.query(`ALTER TABLE staff_booking_notes ADD COLUMN IF NOT EXISTS room_no text`);

  await client.query(`CREATE INDEX IF NOT EXISTS staff_audit_logs_recent_idx ON staff_audit_logs(created_at DESC)`);
  await client.query(`CREATE INDEX IF NOT EXISTS staff_audit_logs_user_idx ON staff_audit_logs(user_key,created_at DESC)`);

  await client.query(`
    DELETE FROM staff_login_rate_limits
    WHERE window_start < now() - interval '2 days'
  `);

  staffSchemaReady=true;
}

export async function pruneStaffHistory(client,{force=false}={}) {
  const now=Date.now();
  if(!force && now-lastStaffPruneAt<10*60*1000) return;

  const {min}=staffHistoryBounds();

  // Only old dates are deleted. Future advance-booking dates remain untouched.
  await client.query(`DELETE FROM staff_room_day WHERE work_date < $1::date`,[min]);
  await client.query(`DELETE FROM staff_booking_notes WHERE work_date < $1::date`,[min]);
  await client.query(`DELETE FROM staff_expenses WHERE work_date < $1::date`,[min]);
  await client.query(`DELETE FROM staff_daily_meta WHERE work_date < $1::date`,[min]);
  await client.query(`
    DELETE FROM staff_audit_logs
    WHERE COALESCE(work_date,(created_at AT TIME ZONE 'Asia/Kolkata')::date) < $1::date
  `,[min]);

  lastStaffPruneAt=now;
}

export function requestMeta(request) {
  const forwarded=String(request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return {
    ip: forwarded || request.headers.get('x-real-ip') || 'local',
    userAgent: String(request.headers.get('user-agent') || '').slice(0,500) || null
  };
}

export async function enforceStaffLoginRateLimit(client,request,{limit=20,windowSeconds=15*60}={}) {
  const {ip}=requestMeta(request);
  const secret=process.env.STAFF_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET || 'greenland-staff-local';
  const keyHash=crypto.createHmac('sha256',secret).update(`staff-login:${ip}`).digest('hex');
  const bucketMs=windowSeconds*1000;
  const windowStart=new Date(Math.floor(Date.now()/bucketMs)*bucketMs).toISOString();

  const {rows:[row]}=await client.query(`
    INSERT INTO staff_login_rate_limits(key_hash,window_start,hits)
    VALUES($1,$2,1)
    ON CONFLICT(key_hash,window_start)
    DO UPDATE SET hits=staff_login_rate_limits.hits+1
    RETURNING hits
  `,[keyHash,windowStart]);

  if(Number(row?.hits || 0)>limit){
    const error=new Error('Too many login attempts. Please wait and try again.');
    error.status=429;
    error.publicMessage=error.message;
    throw error;
  }
}

export async function writeStaffAudit(client,{session,request,action,entityType=null,entityKey=null,workDate=null,beforeData=null,afterData=null,reversible=false}) {
  const meta=requestMeta(request);
  const id=crypto.randomUUID();

  await client.query(`
    INSERT INTO staff_audit_logs(
      id,user_key,user_name,user_role,action,entity_type,entity_key,work_date,
      before_data,after_data,reversible,ip,user_agent
    ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13)
  `,[
    id,session.userKey,session.name,session.role,action,entityType,entityKey,workDate,
    beforeData===null?null:JSON.stringify(beforeData),
    afterData===null?null:JSON.stringify(afterData),
    reversible,meta.ip,meta.userAgent
  ]);

  return id;
}

export async function withStaffClient(fn) {
  return withClient(async client=>{
    await ensureStaffSchema(client);
    await pruneStaffHistory(client);
    return fn(client);
  });
}

export async function getUndoState(client,session) {
  if(session?.role!=='admin') return null;

  const {rows}=await client.query(`
    SELECT id,action,created_at,user_name,entity_type,entity_key,work_date
    FROM staff_audit_logs
    WHERE reversible=true
      AND undone_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  `);

  return rows[0] || null;
}
