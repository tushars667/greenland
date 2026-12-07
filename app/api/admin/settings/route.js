import { isAdminRequest } from '../../../../lib/auth.js';
import { withClient, ensureSchema } from '../../../../lib/db.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';
export const runtime='nodejs';

export async function GET(request){
  if(!isAdminRequest(request)) return Response.json({error:'Unauthorized'},{status:401});
  const data=await withClient(async client=>{
    await ensureSchema(client);
    const [{rows:roomTypes},{rows:breakfastRows}]=await Promise.all([
      client.query('SELECT * FROM room_types ORDER BY id'),
      client.query("SELECT value FROM app_settings WHERE key='breakfast_price_per_person'")
    ]);
    return {roomTypes,breakfastPrice:Number(breakfastRows[0]?.value||0)};
  });
  return Response.json(data);
}

export async function PUT(request){
  try{assertSameOrigin(request);assertJsonRequest(request,16384);}catch(error){return Response.json({error:error.publicMessage||'Invalid request'},{status:error.status||400});}
  if(!isAdminRequest(request)) return Response.json({error:'Unauthorized'},{status:401});
  try{
    const body=await request.json();
    await withClient(async client=>{
      await ensureSchema(client);
      await client.query('BEGIN');
      try{
        for(const rt of body.roomTypes || []){
          if(!['deluxe','super_deluxe'].includes(rt.id)) continue;
          const price=Number(rt.default_price),extra=Number(rt.default_extra_guest_price);
          if(!Number.isInteger(price)||price<0||!Number.isInteger(extra)||extra<0) throw new Error('Default prices must be whole rupee amounts.');
          await client.query('UPDATE room_types SET default_price=$1,default_extra_guest_price=$2,updated_at=now() WHERE id=$3',[price,extra,rt.id]);
        }
        const breakfastPrice=Number(body.breakfastPrice);
        if(!Number.isInteger(breakfastPrice)||breakfastPrice<0) throw new Error('Breakfast price must be a non-negative whole rupee amount.');
        await client.query(`
          INSERT INTO app_settings(key,value,updated_at)
          VALUES('breakfast_price_per_person',$1,now())
          ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()
        `,[String(breakfastPrice)]);
        await client.query('COMMIT');
      }catch(e){await client.query('ROLLBACK');throw e;}
    });
    return Response.json({ok:true});
  }catch(error){return Response.json({error:error.message},{status:400});}
}
