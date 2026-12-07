import { isAdminRequest } from '../../../../lib/auth.js';
import { withClient, ensureSchema, expireOldHolds } from '../../../../lib/db.js';
export const runtime='nodejs';

export async function GET(request){
  if(!isAdminRequest(request)) return Response.json({error:'Unauthorized'},{status:401});
  try{
    const data=await withClient(async client=>{
      await ensureSchema(client); await expireOldHolds(client);
      const {rows:[today]}=await client.query(`
        SELECT
          COUNT(*) FILTER (WHERE status='CONFIRMED' AND check_in=(now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS arrivals,
          COUNT(*) FILTER (WHERE status='CONFIRMED' AND check_out=(now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS departures,
          COUNT(*) FILTER (WHERE status='CONFIRMED')::int AS confirmed_total,
          COALESCE(SUM(amount_paid) FILTER (WHERE status='CONFIRMED'),0)::int AS paid_total
        FROM bookings
      `);
      const {rows:upcoming}=await client.query(`
        SELECT b.code,b.razorpay_payment_id,b.guest_name,b.guest_phone,b.check_in::text,b.check_out::text,
          b.room_count,b.guest_count,b.adults_count,b.children_7_17_count,b.children_under_7_count,
          b.breakfast_selected,b.breakfast_total,b.amount_paid,b.nightly_total,b.status,rt.name room_name
        FROM bookings b JOIN room_types rt ON rt.id=b.room_type
        WHERE b.status='CONFIRMED' AND b.check_out>=(now() AT TIME ZONE 'Asia/Kolkata')::date
        ORDER BY b.check_in,b.created_at DESC LIMIT 8
      `);
      return {today,upcoming};
    });
    return Response.json(data);
  }catch(error){return Response.json({error:error.message},{status:500});}
}
