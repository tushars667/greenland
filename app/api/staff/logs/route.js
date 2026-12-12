import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validWorkDate } from '../../../../lib/staff-db.js';

export const runtime='nodejs';

export async function GET(request){
  const session=getStaffSession(request);
  if(!session || session.role!=='admin') return Response.json({error:'Unauthorized'},{status:401});

  const url=new URL(request.url);
  const date=String(url.searchParams.get('date') || '');
  const userKey=String(url.searchParams.get('user') || '');

  const logs=await withStaffClient(async client=>{
    const values=[];const where=[];
    if(date && validWorkDate(date)){values.push(date);where.push(`work_date=$${values.length}`)}
    if(userKey){values.push(userKey);where.push(`user_key=$${values.length}`)}
    const {rows}=await client.query(`
      SELECT id,created_at,user_key,user_name,user_role,action,entity_type,entity_key,
        work_date::text,before_data,after_data,reversible,undone_at,undone_by,ip,user_agent
      FROM staff_audit_logs
      ${where.length?`WHERE ${where.join(' AND ')}`:''}
      ORDER BY created_at DESC
      LIMIT 1000
    `,values);
    return rows;
  });

  return Response.json({logs},{headers:{'Cache-Control':'no-store'}});
}
