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
  const room=String(value??'').trim();
  if(room && !validRoom(room)) throw new Error(`${label} must be a valid hotel room.`);
  return room;
}

function continueRooms(value){
  const rooms=String(value??'').trim().split(/[,;\s]+/).filter(Boolean);
  if(!rooms.every(validRoom)){
    throw new Error('Enter valid Continue room numbers separated by commas or spaces.');
  }
  return [...new Set(rooms)].join(', ');
}

export async function POST(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});
  if(session.role!=='admin'){
    return Response.json({error:'Only Yash can edit Beer or Room Carry.'},{status:403});
  }

  try{
    assertSameOrigin(request);
    assertJsonRequest(request);

    const body=await request.json();
    const workDate=String(body.date||'');

    if(!validStaffHistoryDate(workDate)){
      return Response.json({error:'Invalid date.'},{status:400});
    }

    const saved=await withStaffClient(async client=>{
      await client.query('BEGIN');

      try{
        // Room zero is reserved for this day's Beer and Room Carry fields.
        await client.query("SELECT pg_advisory_xact_lock($1::date - DATE '2000-01-01', 0)",[workDate]);
        const {rows}=await client.query(`
          SELECT beer_king,beer_tuborg,beer_budweiser,start_room,continue_room,updated_by,updated_at
          FROM staff_daily_meta
          WHERE work_date=$1::date
          FOR UPDATE
        `,[workDate]);

        const before=rows[0]||null;
        // Current clients save one field at a time. Keep supporting full-form saves.
        const values={...before,...body};
        const next={
          beer_king:count(values.beer_king,'King'),
          beer_tuborg:count(values.beer_tuborg,'Tuborg'),
          beer_budweiser:count(values.beer_budweiser,'Budweiser'),
          start_room:roomOrBlank(values.start_room,'Start room'),
          continue_room:continueRooms(values.continue_room)
        };
        if(Object.keys(next).every(key=>next[key]===(before?.[key]??(key.startsWith('beer_')?0:'')))){
          await client.query('COMMIT');
          return {meta:before||next,changed:false};
        }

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
        return {meta:savedRows[0],changed:true};
      }catch(error){
        await client.query('ROLLBACK');
        throw error;
      }
    });

    return Response.json({ok:true,...saved});
  }catch(error){
    return Response.json({error:error.message||'Could not save daily details.'},{status:400});
  }
}
