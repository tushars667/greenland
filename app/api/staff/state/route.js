import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validWorkDate, getUndoState } from '../../../../lib/staff-db.js';

export const runtime='nodejs';

export async function GET(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});

  const url=new URL(request.url);
  const date=url.searchParams.get('date');
  if(!validWorkDate(date)) return Response.json({error:'Invalid date.'},{status:400});

  const data=await withStaffClient(async client=>{
    const [rooms,notes,expenses,undo]=await Promise.all([
      client.query(`SELECT room_no,status,serial_no,updated_by,updated_at FROM staff_room_day WHERE work_date=$1 ORDER BY room_no`,[date]),
      client.query(`SELECT category,slot,guest_name,guest_count,updated_by,updated_at FROM staff_booking_notes WHERE work_date=$1 ORDER BY category,slot`,[date]),
      client.query(`SELECT slot,note,amount,updated_by,updated_at FROM staff_expenses WHERE work_date=$1 ORDER BY slot`,[date]),
      getUndoState(client,session)
    ]);
    return {user:{key:session.userKey,name:session.name,role:session.role},rooms:rooms.rows,notes:notes.rows,expenses:expenses.rows,undo};
  });

  return Response.json(data,{headers:{'Cache-Control':'no-store'}});
}
