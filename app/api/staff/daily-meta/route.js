import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validStaffHistoryDate, validRoom, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

function count(value,name){
  const n=Number(value??0);
  if(!Number.isInteger(n) || n<0 || n>999){
    throw new Error(`${name} must be a whole number from 0 to 999.`);
  }
  return n;
}

function roomOrBlank(value,label){
  const room=String(value||'').replace(/\D/g,'').slice(0,3);
  if(room && !validRoom(room)) throw new Error(`${label} must be a valid hotel room.`);
  return room;
}

export async function POST(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});

  try{
    assertSameOrigin(request);
    assertJsonRequest(request);

    const body=await request.json();
    const workDate=String(body.date||'');

    if(!validStaffHistoryDate(workDate)){
      return Response.json({error:'Invalid date.'},{status:400});
    }

    const next={
      beer_king:count(body.beer_king,'King'),
      beer_tuborg:count(body.beer_tuborg,'Tuborg'),
      beer_budweiser:count(body.beer_budweiser,'Budweiser'),
      start_room:roomOrBlank(body.start_room,'Start room'),
      continue_room:roomOrBlank(body.continue_room,'Continue room'),
      updated_by:session.userKey
    };

    const saved=await withStaffClient(async client=>{
      await client.query('BEGIN');

      try{
        const {rows}=await client.query(`
          SELECT beer_king,beer_tuborg,beer_budweiser,start_room,continue_room,updated_by,updated_at
          FROM staff_daily_meta
          WHERE work_date=$1::date
          FOR UPDATE
        `,[workDate]);

        const before=rows[0]||null;

        const {rows:savedRows}=await client.query(`
          INSERT INTO staff_daily_meta(
            work_date,beer_king,beer_tuborg,beer_budweiser,start_room,continue_room,updated_by,updated_at
          )
          VALUES($1::date,$2,$3,$4,$5,$6,$7,now())
          ON CONFLICT(work_date) DO UPDATE SET
            beer_king=EXCLUDED.beer_king,
            beer_tuborg=EXCLUDED.beer_tuborg,
            beer_budweiser=EXCLUDED.beer_budweiser,
            start_room=EXCLUDED.start_room,
            continue_room=EXCLUDED.continue_room,
            updated_by=EXCLUDED.updated_by,
            updated_at=now()
          RETURNING beer_king,beer_tuborg,beer_budweiser,start_room,continue_room,updated_by,updated_at
        `,[
          workDate,
          next.beer_king,
          next.beer_tuborg,
          next.beer_budweiser,
          next.start_room||null,
          next.continue_room||null,
          session.userKey
        ]);

        await writeStaffAudit(client,{
          session,
          request,
          action:'DAILY_META_SAVE',
          entityType:'daily_meta',
          entityKey:workDate,
          workDate,
          beforeData:before,
          afterData:savedRows[0],
          reversible:true
        });

        await client.query('COMMIT');
        return savedRows[0];
      }catch(error){
        await client.query('ROLLBACK');
        throw error;
      }
    });

    return Response.json({ok:true,meta:saved});
  }catch(error){
    return Response.json({error:error.message||'Could not save daily details.'},{status:400});
  }
}
