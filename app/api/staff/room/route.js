import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validStaffHistoryDate, validRoom, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

function roomConflict(message){
  return Object.assign(new Error(message),{status:409});
}

function roomSnapshot(row){
  if(!row) return null;

  return {
    room_no:String(row.room_no),
    status:row.status || null,
    serial_no:row.serial_no || null,
    late_checkin:Boolean(row.late_checkin),
    late_checkin_serial_no:row.late_checkin_serial_no || null,
    late_checkout:Boolean(row.late_checkout),
    updated_by:row.updated_by
  };
}

async function saveRoomRow(client,workDate,row){
  await client.query(`
    INSERT INTO staff_room_day(
      work_date,room_no,status,serial_no,
      late_checkin,late_checkin_serial_no,late_checkout,
      updated_by,updated_at
    )
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,now())
    ON CONFLICT(work_date,room_no) DO UPDATE SET
      status=EXCLUDED.status,
      serial_no=EXCLUDED.serial_no,
      late_checkin=EXCLUDED.late_checkin,
      late_checkin_serial_no=EXCLUDED.late_checkin_serial_no,
      late_checkout=EXCLUDED.late_checkout,
      updated_by=EXCLUDED.updated_by,
      updated_at=now()
  `,[
    workDate,
    row.room_no,
    row.status,
    row.serial_no,
    row.late_checkin,
    row.late_checkin_serial_no,
    row.late_checkout,
    row.updated_by
  ]);
}

export async function POST(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});

  try{
    assertSameOrigin(request);
    assertJsonRequest(request);

    const body=await request.json();
    const workDate=String(body.date || '');
    const roomNo=String(body.roomNo || '');
    const action=String(body.action || '');

    if(!validStaffHistoryDate(workDate) || !validRoom(roomNo)) {
      return Response.json({error:'Invalid room or date.'},{status:400});
    }

    const result=await withStaffClient(async client=>{
      await client.query('BEGIN');

      try{
        // FOR UPDATE alone cannot lock a room's first check-in of the day.
        await client.query(
          "SELECT pg_advisory_xact_lock($1::date - DATE '2000-01-01', $2::int)",
          [workDate,roomNo]
        );
        const {rows}=await client.query(`
          SELECT room_no,status,serial_no,late_checkin,late_checkin_serial_no,late_checkout,updated_by,
                 EXTRACT(EPOCH FROM updated_at)::text AS version
          FROM staff_room_day
          WHERE work_date=$1 AND room_no=$2
          FOR UPDATE
        `,[workDate,roomNo]);

        const before=roomSnapshot(rows[0] || null);
        const occupied=before?.status==='HR'||before?.status==='NIGHT';
        const serialNo=String(body.serialNo ?? '').trim();
        const stayType=String(body.stayType || '').toUpperCase();

        // A retry of the same save must never create another stay or undo entry.
        if((action==='start' && occupied && before.status===stayType && before.serial_no===serialNo) ||
           (action==='late_checkin' && before?.late_checkin && before.late_checkin_serial_no===serialNo)){
          await client.query('COMMIT');
          return before;
        }

        // A dialog left open on another device can refer to an earlier stay.
        if('expectedVersion' in body && body.expectedVersion!==(rows[0]?.version??null)){
          throw roomConflict(`Room ${roomNo} has changed. Check the refreshed chart and try again.`);
        }

        if(action==='start'){
          if(!['HR','NIGHT'].includes(stayType)) throw new Error('Choose HR or NIGHT.');
          if(!/^\d+$/.test(serialNo)) throw new Error('Sr. No. must contain numbers only.');
          if(occupied) throw roomConflict(`Room ${roomNo} is already occupied. Check out the current stay first.`);

          const keepLateCheckin=stayType==='HR' && Boolean(before?.late_checkin);

          const after={
            room_no:roomNo,
            status:stayType,
            serial_no:serialNo,
            late_checkin:keepLateCheckin,
            late_checkin_serial_no:keepLateCheckin ? (before?.late_checkin_serial_no || null) : null,
            late_checkout:false,
            updated_by:session.userKey
          };

          await saveRoomRow(client,workDate,after);

          await writeStaffAudit(client,{
            session,
            request,
            action:`ROOM_${stayType}`,
            entityType:'room',
            entityKey:roomNo,
            workDate,
            beforeData:before,
            afterData:after,
            reversible:true
          });

          await client.query('COMMIT');
          return after;
        }

        if(action==='late_checkin'){
          if(!/^\d+$/.test(serialNo)) throw new Error('Sr. No. must contain numbers only.');

          const after={
            room_no:roomNo,
            status:before?.status || null,
            serial_no:before?.serial_no || null,
            late_checkin:true,
            late_checkin_serial_no:serialNo,
            late_checkout:Boolean(before?.late_checkout),
            updated_by:session.userKey
          };

          await saveRoomRow(client,workDate,after);

          await writeStaffAudit(client,{
            session,
            request,
            action:'ROOM_LATE_CHECKIN',
            entityType:'room',
            entityKey:roomNo,
            workDate,
            beforeData:before,
            afterData:after,
            reversible:true
          });

          await client.query('COMMIT');
          return after;
        }

        if(action==='late_checkout'){
          if(!before || before.status!=='NIGHT') {
            throw new Error('Late Checkout can only be marked on a NIGHT stay.');
          }

          if(before.late_checkout){
            await client.query('COMMIT');
            return before;
          }

          const after={
            ...before,
            late_checkout:true,
            updated_by:session.userKey
          };

          await saveRoomRow(client,workDate,after);

          await writeStaffAudit(client,{
            session,
            request,
            action:'ROOM_LATE_CHECKOUT',
            entityType:'room',
            entityKey:roomNo,
            workDate,
            beforeData:before,
            afterData:after,
            reversible:true
          });

          await client.query('COMMIT');
          return after;
        }

        if(action==='checkout'){
          if(!occupied) {
            throw roomConflict('Room is not currently occupied.');
          }

          const after={
            room_no:roomNo,
            status:'CO',
            serial_no:before.serial_no || null,
            late_checkin:Boolean(before.late_checkin),
            late_checkin_serial_no:before.late_checkin_serial_no || null,
            late_checkout:false,
            updated_by:session.userKey
          };

          await saveRoomRow(client,workDate,after);

          await writeStaffAudit(client,{
            session,
            request,
            action:'ROOM_CHECKOUT',
            entityType:'room',
            entityKey:roomNo,
            workDate,
            beforeData:before,
            afterData:after,
            reversible:true
          });

          await client.query('COMMIT');
          return after;
        }

        throw new Error('Invalid room action.');
      }catch(error){
        await client.query('ROLLBACK');
        throw error;
      }
    });

    return Response.json({ok:true,result});
  }catch(error){
    return Response.json({error:error.message || 'Room update failed.'},{status:error.status||400});
  }
}
