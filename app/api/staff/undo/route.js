import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validWorkDate, validStaffHistoryDate, validRoom, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

function comparable(type,row){
  if(!row) return null;

  if(type==='room'){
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

  if(type==='note'){
    return {
      category:row.category,
      slot:Number(row.slot),
      guest_name:row.guest_name || '',
      guest_count:row.guest_count===null || row.guest_count===undefined ? null : Number(row.guest_count),
      room_no:row.room_no || null,
      updated_by:row.updated_by
    };
  }

  if(type==='expense'){
    return {
      slot:Number(row.slot),
      note:row.note || '',
      amount:row.amount===null || row.amount===undefined ? null : Number(row.amount),
      updated_by:row.updated_by
    };
  }

  if(type==='daily_meta'){
    return {
      beer_king:Number(row.beer_king||0),
      beer_tuborg:Number(row.beer_tuborg||0),
      beer_budweiser:Number(row.beer_budweiser||0),
      start_room:row.start_room || null,
      continue_room:row.continue_room || null,
      updated_by:row.updated_by
    };
  }

  return row;
}

async function lockUndoLog(client,{roomNo='',workDate=''}={}){
  if(roomNo){
    const {rows}=await client.query(`
      SELECT *
      FROM staff_audit_logs
      WHERE reversible=true
        AND undone_at IS NULL
        AND entity_type='room'
        AND entity_key=$1
        AND work_date=$2::date
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE
    `,[roomNo,workDate]);

    return rows[0] || null;
  }

  const {rows}=await client.query(`
    SELECT *
    FROM staff_audit_logs
    WHERE reversible=true
      AND undone_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE
  `);

  return rows[0] || null;
}

function workDateText(value){
  if(typeof value==='string') return value.slice(0,10);

  if(value instanceof Date && !Number.isNaN(value.getTime())){
    return value.toISOString().slice(0,10);
  }

  return String(value || '').slice(0,10);
}

export async function POST(request){
  const session=getStaffSession(request);

  if(!session){
    return Response.json({ok:false,error:'Unauthorized'},{status:401});
  }

  if(session.role!=='admin'){
    return Response.json({ok:false,error:'Undo is available only to Yash admin.'},{status:403});
  }

  try{
    assertSameOrigin(request);
    assertJsonRequest(request);

    let body={};

    try{
      body=await request.json();
    }catch{
      body={};
    }

    const requestedRoom=String(body?.roomNo || '').trim();
    const requestedDate=String(body?.date || '').trim();

    if(requestedRoom && (!validRoom(requestedRoom) || !validStaffHistoryDate(requestedDate))){
      return Response.json({ok:false,error:'Invalid room/date for room undo.'},{status:400});
    }

    const result=await withStaffClient(async client=>{
      await client.query('BEGIN');

      try{
        const log=await lockUndoLog(client,{
          roomNo:requestedRoom,
          workDate:requestedDate
        });

        if(!log){
          throw new Error(requestedRoom ? 'No room action available to undo.' : 'Nothing to undo.');
        }

        const before=log.before_data;
        const after=log.after_data;
        const workDate=workDateText(log.work_date);

        if(!validWorkDate(workDate)){
          throw new Error('Undo record has an invalid work date.');
        }

        let current=null;

        if(log.entity_type==='room'){
          const q=await client.query(`
            SELECT room_no,status,serial_no,late_checkin,late_checkin_serial_no,late_checkout,updated_by
            FROM staff_room_day
            WHERE work_date=$1::date AND room_no=$2
            FOR UPDATE
          `,[workDate,log.entity_key]);
          current=q.rows[0] || null;
        }else if(log.entity_type==='note'){
          const [category,slotText]=String(log.entity_key).split(':');
          const slot=Number(slotText);

          const q=await client.query(`
            SELECT category,slot,guest_name,guest_count,room_no,updated_by
            FROM staff_booking_notes
            WHERE work_date=$1::date AND category=$2 AND slot=$3
            FOR UPDATE
          `,[workDate,category,slot]);
          current=q.rows[0] || null;
        }else if(log.entity_type==='expense'){
          const slot=Number(log.entity_key);

          const q=await client.query(`
            SELECT slot,note,amount,updated_by
            FROM staff_expenses
            WHERE work_date=$1::date AND slot=$2
            FOR UPDATE
          `,[workDate,slot]);
          current=q.rows[0] || null;
        }else if(log.entity_type==='daily_meta'){
          const q=await client.query(`
            SELECT beer_king,beer_tuborg,beer_budweiser,start_room,continue_room,updated_by
            FROM staff_daily_meta
            WHERE work_date=$1::date
            FOR UPDATE
          `,[workDate]);
          current=q.rows[0] || null;
        }else{
          throw new Error('This action cannot be undone.');
        }

        if(JSON.stringify(comparable(log.entity_type,current))!==JSON.stringify(comparable(log.entity_type,after))){
          throw new Error('This item was changed again after that action, so it cannot be safely undone.');
        }

        if(log.entity_type==='room'){
          if(before){
            const normalized=comparable('room',before);

            await client.query(`
              INSERT INTO staff_room_day(
                work_date,room_no,status,serial_no,
                late_checkin,late_checkin_serial_no,late_checkout,
                updated_by,updated_at
              )
              VALUES($1::date,$2,$3,$4,$5,$6,$7,$8,now())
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
              normalized.room_no,
              normalized.status,
              normalized.serial_no,
              normalized.late_checkin,
              normalized.late_checkin_serial_no,
              normalized.late_checkout,
              normalized.updated_by || session.userKey
            ]);
          }else{
            await client.query(`
              DELETE FROM staff_room_day
              WHERE work_date=$1::date AND room_no=$2
            `,[workDate,log.entity_key]);
          }
        }

        if(log.entity_type==='note'){
          const [category,slotText]=String(log.entity_key).split(':');
          const slot=Number(slotText);

          if(before){
            const normalized=comparable('note',before);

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
            `,[
              workDate,
              category,
              slot,
              normalized.guest_name,
              normalized.guest_count,
              normalized.room_no,
              normalized.updated_by || session.userKey
            ]);
          }else{
            await client.query(`
              DELETE FROM staff_booking_notes
              WHERE work_date=$1::date AND category=$2 AND slot=$3
            `,[workDate,category,slot]);
          }
        }

        if(log.entity_type==='expense'){
          const slot=Number(log.entity_key);

          if(before){
            const normalized=comparable('expense',before);

            await client.query(`
              INSERT INTO staff_expenses(work_date,slot,note,amount,updated_by,updated_at)
              VALUES($1::date,$2,$3,$4,$5,now())
              ON CONFLICT(work_date,slot) DO UPDATE SET
                note=EXCLUDED.note,
                amount=EXCLUDED.amount,
                updated_by=EXCLUDED.updated_by,
                updated_at=now()
            `,[workDate,slot,normalized.note,normalized.amount,normalized.updated_by || session.userKey]);
          }else{
            await client.query(`
              DELETE FROM staff_expenses
              WHERE work_date=$1::date AND slot=$2
            `,[workDate,slot]);
          }
        }

        if(log.entity_type==='daily_meta'){
          if(before){
            const normalized=comparable('daily_meta',before);

            await client.query(`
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
            `,[
              workDate,
              normalized.beer_king,
              normalized.beer_tuborg,
              normalized.beer_budweiser,
              normalized.start_room,
              normalized.continue_room,
              normalized.updated_by || session.userKey
            ]);
          }else{
            await client.query(`
              DELETE FROM staff_daily_meta
              WHERE work_date=$1::date
            `,[workDate]);
          }
        }

        await client.query(`
          UPDATE staff_audit_logs
          SET undone_at=now(),undone_by=$2
          WHERE id=$1
        `,[log.id,session.userKey]);

        await writeStaffAudit(client,{
          session,
          request,
          action:`UNDO_${log.action}`,
          entityType:log.entity_type,
          entityKey:log.entity_key,
          workDate,
          beforeData:after,
          afterData:before,
          reversible:false
        });

        await client.query('COMMIT');

        return {
          undone:log.action,
          roomNo:log.entity_type==='room' ? log.entity_key : null
        };
      }catch(error){
        try{
          await client.query('ROLLBACK');
        }catch{}
        throw error;
      }
    });

    return Response.json({ok:true,...result});
  }catch(error){
    console.error('STAFF_UNDO_FAILED',error);

    return Response.json({
      ok:false,
      error:error?.message || 'Undo failed.'
    },{status:400});
  }
}
