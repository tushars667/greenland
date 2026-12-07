import { isAdminRequest } from '../../../../lib/auth.js';
import { withClient, ensureSchema, expireOldHolds } from '../../../../lib/db.js';
export const runtime='nodejs';

export async function GET(request){
  if(!isAdminRequest(request)) return Response.json({error:'Unauthorized'},{status:401});
  try{
    const url=new URL(request.url);
    const q=(url.searchParams.get('q')||'').trim();
    const rows=await withClient(async client=>{
      await ensureSchema(client);await expireOldHolds(client);
      const result=await client.query(`
        SELECT b.*,b.check_in::text AS check_in,b.check_out::text AS check_out,rt.name room_name
        FROM bookings b
        JOIN room_types rt ON rt.id=b.room_type
        WHERE (
          $1=''
          OR b.code ILIKE '%'||$1||'%'
          OR COALESCE(b.razorpay_payment_id,'') ILIKE '%'||$1||'%'
          OR b.guest_name ILIKE '%'||$1||'%'
          OR b.guest_phone ILIKE '%'||$1||'%'
          OR COALESCE(b.guest_email,'') ILIKE '%'||$1||'%'
        )
        ORDER BY b.created_at DESC LIMIT 150
      `,[q]);
      return result.rows;
    });
    return Response.json({rows});
  }catch(error){return Response.json({error:error.message},{status:400});}
}
