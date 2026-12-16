import { getStaffSession } from '../../../../lib/staff-auth.js';
import { withStaffClient, validStaffHistoryDate, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin, cleanText } from '../../../../lib/security.js';

export const runtime='nodejs';

export async function POST(request){
  const session=getStaffSession(request);
  if(!session) return Response.json({error:'Unauthorized'},{status:401});
  try{
    assertSameOrigin(request);assertJsonRequest(request);
    const body=await request.json();
    const workDate=String(body.date || '');
    const slot=Number(body.slot);
    const note=cleanText(body.note,160);
    const amount=body.amount==='' || body.amount===null || body.amount===undefined ? null : Number(body.amount);

    if(!validStaffHistoryDate(workDate) || !Number.isInteger(slot) || slot<1 || slot>30) return Response.json({error:'Invalid expense row.'},{status:400});
    if(amount!==null && (!Number.isFinite(amount) || amount<0 || amount>10000000)) return Response.json({error:'Enter a valid expense amount.'},{status:400});

    await withStaffClient(async client=>{
      await client.query('BEGIN');
      try{
        const {rows}=await client.query(`SELECT slot,note,amount,updated_by,updated_at FROM staff_expenses WHERE work_date=$1 AND slot=$2 FOR UPDATE`,[workDate,slot]);
        const before=rows[0] || null;
        const normalizedAmount=amount===null?null:Number(amount.toFixed(2));
        const after=(note || normalizedAmount!==null) ? {slot,note,amount:normalizedAmount,updated_by:session.userKey} : null;
        const comparableBefore=before ? {slot:Number(before.slot),note:before.note || '',amount:before.amount===null?null:Number(before.amount),updated_by:before.updated_by} : null;
        if(JSON.stringify(comparableBefore)===JSON.stringify(after)) {await client.query('COMMIT');return;}

        if(after){
          await client.query(`
            INSERT INTO staff_expenses(work_date,slot,note,amount,updated_by,updated_at)
            VALUES($1,$2,$3,$4,$5,now())
            ON CONFLICT(work_date,slot) DO UPDATE SET note=EXCLUDED.note,amount=EXCLUDED.amount,updated_by=EXCLUDED.updated_by,updated_at=now()
          `,[workDate,slot,note,normalizedAmount,session.userKey]);
        }else{
          await client.query(`DELETE FROM staff_expenses WHERE work_date=$1 AND slot=$2`,[workDate,slot]);
        }

        await writeStaffAudit(client,{session,request,action:after?'EXPENSE_SAVE':'EXPENSE_CLEAR',entityType:'expense',entityKey:String(slot),workDate,beforeData:before,afterData:after,reversible:true});
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK');throw error;}
    });
    return Response.json({ok:true});
  }catch(error){
    return Response.json({error:error.message || 'Could not save expense.'},{status:400});
  }
}
