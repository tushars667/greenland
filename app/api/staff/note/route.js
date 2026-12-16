import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validStaffHistoryDate, validRoom, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin, cleanText } from '../../../../lib/security.js';

export const runtime='nodejs';

function normalizeRoomList(value){
  const raw=String(value||'').trim();
  if(!raw) return '';

  const tokens=raw.match(/\d{3}/g)||[];
  const leftovers=raw
    .replace(/\d{3}/g,'')
    .replace(/[\s,;/&+|\-]+/g,'');

  if(leftovers || !tokens.length){
    throw new Error('Room No. can contain hotel room numbers only, e.g. 207, 208.');
  }

  const unique=[...new Set(tokens)];

  if(unique.length>10){
    throw new Error('Maximum 10 rooms can be listed in one note row.');
  }

  for(const room of unique){
    if(!validRoom(room)){
      throw new Error(`Invalid hotel room number: ${room}`);
    }
  }

  return unique.join(', ');
}

export async function POST(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});

  try{
    assertSameOrigin(request);
    assertJsonRequest(request);

    const body=await request.json();
    const workDate=String(body.date || '');
    const category=String(body.category || '');
    const slot=Number(body.slot);
    const guestName=cleanText(body.guestName,100);
    const guestCount=body.guestCount==='' || body.guestCount===null || body.guestCount===undefined
      ? null
      : Number(body.guestCount);
    const roomNo=normalizeRoomList(body.roomNo);

    if(
      !validStaffHistoryDate(workDate) ||
      !['deluxe','super_deluxe'].includes(category) ||
      !Number.isInteger(slot) ||
      slot<1 ||
      slot>20
    ){
      return Response.json({error:'Invalid note row.'},{status:400});
    }

    if(guestCount!==null && (!Number.isInteger(guestCount) || guestCount<1 || guestCount>30)){
      return Response.json({error:'Number must be between 1 and 30.'},{status:400});
    }

    await withStaffClient(async client=>{
      await client.query('BEGIN');

      try{
        const {rows}=await client.query(`
          SELECT category,slot,guest_name,guest_count,room_no,updated_by,updated_at
          FROM staff_booking_notes
          WHERE work_date=$1::date AND category=$2 AND slot=$3
          FOR UPDATE
        `,[workDate,category,slot]);

        const before=rows[0] || null;
        const after=(guestName || guestCount!==null || roomNo)
          ? {
              category,
              slot,
              guest_name:guestName,
              guest_count:guestCount,
              room_no:roomNo || null,
              updated_by:session.userKey
            }
          : null;

        const comparableBefore=before ? {
          category:before.category,
          slot:Number(before.slot),
          guest_name:before.guest_name || '',
          guest_count:before.guest_count===null?null:Number(before.guest_count),
          room_no:before.room_no || null,
          updated_by:before.updated_by
        } : null;

        if(JSON.stringify(comparableBefore)===JSON.stringify(after)){
          await client.query('COMMIT');
          return;
        }

        if(after){
          await client.query(`
            INSERT INTO staff_booking_notes(
              work_date,category,slot,guest_name,guest_count,room_no,updated_by,updated_at
            )
            VALUES($1::date,$2,$3,$4,$5,$6,$7,now())
            ON CONFLICT(work_date,category,slot) DO UPDATE SET
              guest_name=EXCLUDED.guest_name,
              guest_count=EXCLUDED.guest_count,
              room_no=EXCLUDED.room_no,
              updated_by=EXCLUDED.updated_by,
              updated_at=now()
          `,[workDate,category,slot,guestName,guestCount,roomNo||null,session.userKey]);
        }else{
          await client.query(`
            DELETE FROM staff_booking_notes
            WHERE work_date=$1::date AND category=$2 AND slot=$3
          `,[workDate,category,slot]);
        }

        await writeStaffAudit(client,{
          session,
          request,
          action:after?'NOTE_SAVE':'NOTE_CLEAR',
          entityType:'note',
          entityKey:`${category}:${slot}`,
          workDate,
          beforeData:before,
          afterData:after,
          reversible:true
        });

        await client.query('COMMIT');
      }catch(error){
        await client.query('ROLLBACK');
        throw error;
      }
    });

    return Response.json({ok:true,roomNo});
  }catch(error){
    return Response.json({error:error.message || 'Could not save note.'},{status:400});
  }
}
