import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

function comparable(type,row){
  if(!row) return null;
  if(type==='room') return {room_no:String(row.room_no),status:row.status,serial_no:row.serial_no || null,updated_by:row.updated_by};
  if(type==='note') return {category:row.category,slot:Number(row.slot),guest_name:row.guest_name || '',guest_count:row.guest_count===null?null:Number(row.guest_count),updated_by:row.updated_by};
  if(type==='expense') return {slot:Number(row.slot),note:row.note || '',amount:row.amount===null?null:Number(row.amount),updated_by:row.updated_by};
  return row;
}

export async function POST(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});
  try{assertSameOrigin(request)}catch{return Response.json({error:'Invalid request.'},{status:400})}

  try{
    const result=await withStaffClient(async client=>{
      await client.query('BEGIN');
      try{
        const {rows}=await client.query(`
          SELECT * FROM staff_audit_logs
          WHERE user_key=$1 AND reversible=true AND undone_at IS NULL
            AND created_at >= now()-interval '10 minutes'
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE
        `,[session.userKey]);
        const log=rows[0];
        if(!log) throw new Error('Nothing to undo from the last 10 minutes.');

        const before=log.before_data;
        const after=log.after_data;
        const workDate=String(log.work_date).slice(0,10);
        let current=null;

        if(log.entity_type==='room'){
          const q=await client.query(`SELECT room_no,status,serial_no,updated_by FROM staff_room_day WHERE work_date=$1 AND room_no=$2 FOR UPDATE`,[workDate,log.entity_key]);
          current=q.rows[0] || null;
        }else if(log.entity_type==='note'){
          const [category,slotText]=String(log.entity_key).split(':');
          const q=await client.query(`SELECT category,slot,guest_name,guest_count,updated_by FROM staff_booking_notes WHERE work_date=$1 AND category=$2 AND slot=$3 FOR UPDATE`,[workDate,category,Number(slotText)]);
          current=q.rows[0] || null;
        }else if(log.entity_type==='expense'){
          const q=await client.query(`SELECT slot,note,amount,updated_by FROM staff_expenses WHERE work_date=$1 AND slot=$2 FOR UPDATE`,[workDate,Number(log.entity_key)]);
          current=q.rows[0] || null;
        }else{
          throw new Error('This action cannot be undone.');
        }

        if(JSON.stringify(comparable(log.entity_type,current))!==JSON.stringify(comparable(log.entity_type,after))){
          throw new Error('This item was changed again after your action, so it cannot be safely undone.');
        }

        if(log.entity_type==='room'){
          if(before){
            await client.query(`
              INSERT INTO staff_room_day(work_date,room_no,status,serial_no,updated_by,updated_at)
              VALUES($1,$2,$3,$4,$5,now())
              ON CONFLICT(work_date,room_no) DO UPDATE SET status=EXCLUDED.status,serial_no=EXCLUDED.serial_no,updated_by=EXCLUDED.updated_by,updated_at=now()
            `,[workDate,before.room_no,before.status,before.serial_no,before.updated_by || session.userKey]);
          }else{
            await client.query(`DELETE FROM staff_room_day WHERE work_date=$1 AND room_no=$2`,[workDate,log.entity_key]);
          }
        }

        if(log.entity_type==='note'){
          const [category,slotText]=String(log.entity_key).split(':');
          const slot=Number(slotText);
          if(before){
            await client.query(`
              INSERT INTO staff_booking_notes(work_date,category,slot,guest_name,guest_count,updated_by,updated_at)
              VALUES($1,$2,$3,$4,$5,$6,now())
              ON CONFLICT(work_date,category,slot) DO UPDATE SET guest_name=EXCLUDED.guest_name,guest_count=EXCLUDED.guest_count,updated_by=EXCLUDED.updated_by,updated_at=now()
            `,[workDate,category,slot,before.guest_name || '',before.guest_count,before.updated_by || session.userKey]);
          }else{
            await client.query(`DELETE FROM staff_booking_notes WHERE work_date=$1 AND category=$2 AND slot=$3`,[workDate,category,slot]);
          }
        }

        if(log.entity_type==='expense'){
          const slot=Number(log.entity_key);
          if(before){
            await client.query(`
              INSERT INTO staff_expenses(work_date,slot,note,amount,updated_by,updated_at)
              VALUES($1,$2,$3,$4,$5,now())
              ON CONFLICT(work_date,slot) DO UPDATE SET note=EXCLUDED.note,amount=EXCLUDED.amount,updated_by=EXCLUDED.updated_by,updated_at=now()
            `,[workDate,slot,before.note || '',before.amount,before.updated_by || session.userKey]);
          }else{
            await client.query(`DELETE FROM staff_expenses WHERE work_date=$1 AND slot=$2`,[workDate,slot]);
          }
        }

        await client.query(`UPDATE staff_audit_logs SET undone_at=now(),undone_by=$2 WHERE id=$1`,[log.id,session.userKey]);
        await writeStaffAudit(client,{session,request,action:`UNDO_${log.action}`,entityType:log.entity_type,entityKey:log.entity_key,workDate,beforeData:after,afterData:before,reversible:false});
        await client.query('COMMIT');
        return {undone:log.action};
      }catch(error){await client.query('ROLLBACK');throw error;}
    });
    return Response.json({ok:true,...result});
  }catch(error){
    return Response.json({error:error.message || 'Undo failed.'},{status:400});
  }
}
