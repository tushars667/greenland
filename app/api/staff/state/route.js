import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validStaffHistoryDate, getUndoState, staffHistoryBounds, HOTEL_ROOMS } from '../../../../lib/staff-db.js';

export const runtime='nodejs';

function buildRoomVisits(rows){
  const visits={};

  for(const row of rows){
    const roomNo=String(row.room_no||'');
    if(!roomNo) continue;
    if(!visits[roomNo]) visits[roomNo]=[];

    if(row.action==='ROOM_HR'||row.action==='ROOM_NIGHT'){
      visits[roomNo].push({
        kind:row.action==='ROOM_HR'?'HR':'NIGHT',
        phase:'active',
        serial_no:row.after_data?.serial_no||null,
        started_at:row.created_at
      });
      continue;
    }

    if(row.action==='ROOM_CHECKOUT'){
      let current=null;

      for(let i=visits[roomNo].length-1;i>=0;i--){
        if(visits[roomNo][i].phase==='active'){
          current=visits[roomNo][i];
          break;
        }
      }

      if(current){
        current.phase='co';
        current.checked_out_at=row.created_at;
      }else{
        const previousStatus=row.before_data?.status;

        visits[roomNo].push({
          kind:previousStatus==='HR'?'HR':previousStatus==='NIGHT'?'NIGHT':null,
          phase:'co',
          serial_no:row.before_data?.serial_no||row.after_data?.serial_no||null,
          started_at:null,
          checked_out_at:row.created_at
        });
      }
    }
  }

  return visits;
}

export async function GET(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});

  const url=new URL(request.url);
  const date=String(url.searchParams.get('date') || '');

  if(!validStaffHistoryDate(date)){
    const history=staffHistoryBounds();

    return Response.json({
      error:`Choose a date from ${history.min} to ${history.max}.`,
      history
    },{status:400});
  }

  const data=await withStaffClient(async client=>{
    const [rooms,notes,expenses,roomLogs,meta,undo]=await Promise.all([
      client.query(`
        SELECT room_no,status,serial_no,late_checkin,late_checkin_serial_no,late_checkout,updated_by,updated_at
        FROM staff_room_day
        WHERE work_date=$1::date
        ORDER BY room_no
      `,[date]),
      client.query(`
        SELECT category,slot,guest_name,guest_count,room_no,updated_by,updated_at
        FROM staff_booking_notes
        WHERE work_date=$1::date
        ORDER BY category,slot
      `,[date]),
      client.query(`
        SELECT slot,note,amount,updated_by,updated_at
        FROM staff_expenses
        WHERE work_date=$1::date
        ORDER BY slot
      `,[date]),
      client.query(`
        SELECT entity_key AS room_no,action,before_data,after_data,created_at
        FROM staff_audit_logs
        WHERE work_date=$1::date
          AND entity_type='room'
          AND action IN ('ROOM_HR','ROOM_NIGHT','ROOM_CHECKOUT')
          AND undone_at IS NULL
        ORDER BY created_at ASC
      `,[date]),
      client.query(`
        SELECT beer_king,beer_tuborg,beer_budweiser,start_room,continue_room,updated_by,updated_at
        FROM staff_daily_meta
        WHERE work_date=$1::date
      `,[date]),
      getUndoState(client,session)
    ]);

    const inUse=rooms.rows.filter(row=>row.status==='HR'||row.status==='NIGHT').length;

    return {
      user:{key:session.userKey,name:session.name,role:session.role},
      history:staffHistoryBounds(),
      summary:{inUse,totalRooms:HOTEL_ROOMS.length},
      rooms:rooms.rows,
      visits:buildRoomVisits(roomLogs.rows),
      notes:notes.rows,
      expenses:expenses.rows,
      meta:meta.rows[0]||{
        beer_king:0,
        beer_tuborg:0,
        beer_budweiser:0,
        start_room:'',
        continue_room:''
      },
      undo
    };
  });

  return Response.json(data,{headers:{'Cache-Control':'no-store'}});
}
