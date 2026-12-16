import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validStaffHistoryDate } from '../../../../lib/staff-db.js';

export const runtime='nodejs';

function sortEntries(entries){
  return entries.sort((a,b)=>{
    const roomDiff=Number(a.room_no)-Number(b.room_no);
    if(roomDiff!==0) return roomDiff;
    return new Date(a.created_at).getTime()-new Date(b.created_at).getTime();
  });
}

export async function GET(request){
  const session=getStaffSession(request);

  if(!session || session.role!=='admin'){
    return Response.json({error:'Unauthorized'},{status:401});
  }

  const url=new URL(request.url);
  const date=String(url.searchParams.get('date')||'');

  if(!validStaffHistoryDate(date)){
    return Response.json({error:'Invalid report date.'},{status:400});
  }

  const data=await withStaffClient(async client=>{
    const [events,meta]=await Promise.all([
      client.query(`
        SELECT
          entity_key AS room_no,
          action,
          CASE
            WHEN action='ROOM_LATE_CHECKIN' THEN after_data->>'late_checkin_serial_no'
            ELSE after_data->>'serial_no'
          END AS serial_no,
          created_at
        FROM staff_audit_logs
        WHERE work_date=$1::date
          AND entity_type='room'
          AND action IN ('ROOM_HR','ROOM_NIGHT','ROOM_LATE_CHECKIN')
          AND undone_at IS NULL
        ORDER BY created_at ASC
      `,[date]),
      client.query(`
        SELECT beer_king,beer_tuborg,beer_budweiser
        FROM staff_daily_meta
        WHERE work_date=$1::date
      `,[date])
    ]);

    const actual=events.rows.filter(row=>row.action==='ROOM_HR'||row.action==='ROOM_NIGHT');

    const actualKeys=new Set(
      actual.map(row=>`${row.room_no}:${row.serial_no||''}`)
    );

    const pendingLate=events.rows.filter(row=>
      row.action==='ROOM_LATE_CHECKIN' &&
      row.serial_no &&
      !actualKeys.has(`${row.room_no}:${row.serial_no}`)
    );

    const entries=sortEntries(
      [...actual,...pendingLate]
        .filter(row=>row.serial_no)
        .map(row=>({
          room_no:String(row.room_no),
          serial_no:String(row.serial_no),
          action:row.action,
          created_at:row.created_at
        }))
    );

    return {
      entries,
      totals:{
        hourly:actual.filter(row=>row.action==='ROOM_HR').length,
        night:actual.filter(row=>row.action==='ROOM_NIGHT').length
      },
      beer:{
        king:Number(meta.rows[0]?.beer_king||0),
        tuborg:Number(meta.rows[0]?.beer_tuborg||0),
        budweiser:Number(meta.rows[0]?.beer_budweiser||0)
      }
    };
  });

  return Response.json(data,{headers:{'Cache-Control':'no-store'}});
}
