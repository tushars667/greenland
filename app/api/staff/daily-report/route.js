import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validStaffHistoryDate, staffHistoryBounds } from '../../../../lib/staff-db.js';
import { createStaffDailyReportPdf } from '../../../../lib/staff-report.js';

export const runtime='nodejs';

export async function GET(request){
  const session=getStaffSession(request);

  if(!session || session.role!=='admin'){
    return new Response('Unauthorized',{status:401,headers:{'Cache-Control':'no-store'}});
  }

  try{
    const url=new URL(request.url);
    const date=String(url.searchParams.get('date') || '');

    if(!validStaffHistoryDate(date)){
      const history=staffHistoryBounds();

      return new Response(`Only the latest ${history.days} days are available.`,{
        status:400,
        headers:{'Cache-Control':'no-store'}
      });
    }

    const data=await withStaffClient(async client=>{
      const [rooms,events,expenses,notes]=await Promise.all([
        client.query(`
          SELECT room_no,status,serial_no,late_checkin,late_checkin_serial_no,late_checkout
          FROM staff_room_day
          WHERE work_date=$1::date
          ORDER BY room_no
        `,[date]),
        client.query(`
          SELECT entity_key AS room_no,action,before_data,after_data,created_at
          FROM staff_audit_logs
          WHERE work_date=$1::date
            AND entity_type='room'
            AND action IN (
              'ROOM_HR',
              'ROOM_NIGHT',
              'ROOM_CHECKOUT',
              'ROOM_LATE_CHECKIN',
              'ROOM_LATE_CHECKOUT'
            )
            AND undone_at IS NULL
          ORDER BY created_at ASC
        `,[date]),
        client.query(`
          SELECT slot,note,amount
          FROM staff_expenses
          WHERE work_date=$1::date
          ORDER BY slot
        `,[date]),
        client.query(`
          SELECT category,slot,guest_name,guest_count,room_no
          FROM staff_booking_notes
          WHERE work_date=$1::date
          ORDER BY category,slot
        `,[date])
      ]);

      return {
        rooms:rooms.rows,
        events:events.rows,
        expenses:expenses.rows,
        notes:notes.rows
      };
    });

    const pdf=await createStaffDailyReportPdf({date,...data});

    return new Response(pdf,{
      headers:{
        'Content-Type':'application/pdf',
        'Content-Disposition':`attachment; filename="greenland-staff-${date}.pdf"`,
        'Cache-Control':'private, no-store',
        'X-Robots-Tag':'noindex, nofollow'
      }
    });
  }catch(error){
    console.error('Staff daily report failed:',error);

    return new Response('Could not generate staff report.',{
      status:500,
      headers:{'Cache-Control':'no-store'}
    });
  }
}
