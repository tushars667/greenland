import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validWorkDate, validRoom, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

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

    if(!validWorkDate(workDate) || !validRoom(roomNo)) {
      return Response.json({error:'Invalid room or date.'},{status:400});
    }

    const result=await withStaffClient(async client=>{
      await client.query('BEGIN');
      try{
        const {rows}=await client.query(`
          SELECT room_no,status,serial_no,updated_by,updated_at
          FROM staff_room_day
          WHERE work_date=$1 AND room_no=$2
          FOR UPDATE
        `,[workDate,roomNo]);

        const before=rows[0] || null;

        if(action==='start'){
          const stayType=String(body.stayType || '').toUpperCase();
          const serialNo=String(body.serialNo ?? '').trim();

          if(!['HR','NIGHT'].includes(stayType)) throw new Error('Choose HR or NIGHT.');
          if(!/^\d+$/.test(serialNo)) throw new Error('Sr. No. must contain numbers only.');

          const after={
            room_no:roomNo,
            status:stayType,
            serial_no:serialNo,
            updated_by:session.userKey
          };

          await client.query(`
            INSERT INTO staff_room_day(work_date,room_no,status,serial_no,updated_by,updated_at)
            VALUES($1,$2,$3,$4,$5,now())
            ON CONFLICT(work_date,room_no) DO UPDATE SET
              status=EXCLUDED.status,
              serial_no=EXCLUDED.serial_no,
              updated_by=EXCLUDED.updated_by,
              updated_at=now()
          `,[workDate,roomNo,stayType,serialNo,session.userKey]);

          await writeStaffAudit(client,{
            session,request,action:`ROOM_${stayType}`,
            entityType:'room',entityKey:roomNo,workDate,
            beforeData:before,afterData:after,reversible:true
          });

          await client.query('COMMIT');
          return after;
        }

        if(action==='checkout'){
          if(!before || !['HR','NIGHT'].includes(before.status)) {
            throw new Error('Room is not currently occupied.');
          }

          const after={
            room_no:roomNo,
            status:'CO',
            serial_no:before.serial_no || null,
            updated_by:session.userKey
          };

          await client.query(`
            UPDATE staff_room_day
            SET status='CO',updated_by=$3,updated_at=now()
            WHERE work_date=$1 AND room_no=$2
          `,[workDate,roomNo,session.userKey]);

          await writeStaffAudit(client,{
            session,request,action:'ROOM_CHECKOUT',
            entityType:'room',entityKey:roomNo,workDate,
            beforeData:before,afterData:after,reversible:true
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
    return Response.json({error:error.message || 'Room update failed.'},{status:400});
  }
}
