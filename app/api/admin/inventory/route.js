import { isAdminRequest } from '../../../../lib/auth.js';
import { withClient, ensureSchema, expireOldHolds } from '../../../../lib/db.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

async function inventoryRows(client,start,end){
  const {rows}=await client.query(`
    WITH dates AS (
      SELECT generate_series($1::date,$2::date,interval '1 day')::date stay_date
    ), booked AS (
      SELECT d.stay_date,rt.id room_type,
        COALESCE(SUM(b.room_count) FILTER (WHERE b.id IS NOT NULL),0)::int booked
      FROM dates d CROSS JOIN room_types rt
      LEFT JOIN bookings b ON b.room_type=rt.id
        AND b.check_in<=d.stay_date AND b.check_out>d.stay_date
        AND (b.status='CONFIRMED' OR (b.status='HOLD' AND b.expires_at>now()) OR (b.status='PAYMENT_PENDING' AND b.expires_at>now()))
      GROUP BY d.stay_date,rt.id
    )
    SELECT d.stay_date::text,rt.id room_type,rt.name,rt.total_rooms,
      COALESCE(o.inventory_cap,rt.total_rooms)::int inventory_cap,
      booked.booked::int booked,
      GREATEST(0,COALESCE(o.inventory_cap,rt.total_rooms)-booked.booked)::int available,
      COALESCE(o.nightly_price,rt.default_price)::int price,
      COALESCE(o.extra_guest_price,rt.default_extra_guest_price)::int extra_guest_price
    FROM dates d CROSS JOIN room_types rt
    JOIN booked ON booked.stay_date=d.stay_date AND booked.room_type=rt.id
    LEFT JOIN inventory_overrides o ON o.stay_date=d.stay_date AND o.room_type=rt.id
    ORDER BY d.stay_date,rt.id
  `,[start,end]);
  return rows;
}

export async function GET(request){
  if(!isAdminRequest(request)) return Response.json({error:'Unauthorized'},{status:401});
  try{
    const url=new URL(request.url);
    const month=url.searchParams.get('month') || new Date().toISOString().slice(0,7);
    if(!/^\d{4}-\d{2}$/.test(month)) throw new Error('Invalid month');
    const start=`${month}-01`;
    const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
    const rows=await withClient(async client=>{await ensureSchema(client);await expireOldHolds(client);return inventoryRows(client,start,end)});
    return Response.json({month,rows});
  }catch(error){return Response.json({error:error.message},{status:400});}
}

export async function PUT(request){
  try{assertSameOrigin(request);assertJsonRequest(request,32768);}catch(error){return Response.json({error:error.publicMessage||'Invalid request'},{status:error.status||400});}
  if(!isAdminRequest(request)) return Response.json({error:'Unauthorized'},{status:401});
  try{
    const body=await request.json();
    const start=body.startDate,end=body.endDate || body.startDate;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'') || !/^\d{4}-\d{2}-\d{2}$/.test(end||'') || end<start) throw new Error('Invalid date range');
    if((new Date(end)-new Date(start))/86400000>366) throw new Error('Date range is too large');

    await withClient(async client=>{
      await ensureSchema(client);await expireOldHolds(client);
      await client.query('BEGIN');
      try{
        for(const roomType of ['deluxe','super_deluxe']){
          const incoming=body[roomType];
          if(!incoming) continue;
          await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`greenland-booking:${roomType}`]);
          const desiredAvailable=Number(incoming.available);
          const price=Number(incoming.price);
          const extra=Number(incoming.extraGuestPrice);
          if(!Number.isInteger(desiredAvailable)||desiredAvailable<0||!Number.isInteger(price)||price<0||!Number.isInteger(extra)||extra<0) throw new Error('Availability and prices must be positive whole numbers.');
          const {rows:[rt]}=await client.query('SELECT total_rooms FROM room_types WHERE id=$1',[roomType]);
          const {rows:dates}=await client.query(`SELECT generate_series($1::date,$2::date,interval '1 day')::date::text AS d`,[start,end]);
          for(const {d} of dates){
            const {rows:[count]}=await client.query(`
              SELECT COALESCE(SUM(room_count),0)::int booked FROM bookings
              WHERE room_type=$1 AND check_in<=$2::date AND check_out>$2::date
                AND (status='CONFIRMED' OR (status='HOLD' AND expires_at>now()) OR (status='PAYMENT_PENDING' AND expires_at>now()))
            `,[roomType,d]);
            const maxAvailable=Math.max(0,Number(rt.total_rooms)-Number(count.booked));
            if(desiredAvailable>maxAvailable) throw new Error(`${roomType==='deluxe'?'Deluxe':'Super Deluxe'} can have at most ${maxAvailable} available on ${d} because ${count.booked} are already booked/held.`);
            const cap=Number(count.booked)+desiredAvailable;
            await client.query(`
              INSERT INTO inventory_overrides(stay_date,room_type,inventory_cap,nightly_price,extra_guest_price,updated_at)
              VALUES($1,$2,$3,$4,$5,now())
              ON CONFLICT(stay_date,room_type) DO UPDATE SET
                inventory_cap=EXCLUDED.inventory_cap,nightly_price=EXCLUDED.nightly_price,
                extra_guest_price=EXCLUDED.extra_guest_price,updated_at=now()
            `,[d,roomType,cap,price,extra]);
          }
        }
        await client.query('COMMIT');
      }catch(e){await client.query('ROLLBACK');throw e;}
    });
    return Response.json({ok:true});
  }catch(error){return Response.json({error:error.message},{status:400});}
}
