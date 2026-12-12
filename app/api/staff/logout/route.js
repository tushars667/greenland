import { getStaffSession, staffCookieName } from '../../../../lib/staff-auth.js';
import { withStaffClient, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

export async function POST(request){
  try{assertSameOrigin(request)}catch{}
  const session=getStaffSession(request);
  if(session){
    await withStaffClient(client=>writeStaffAudit(client,{session,request,action:'LOGOUT'})).catch(()=>null);
  }
  const response=Response.json({ok:true});
  response.cookies.set(staffCookieName,'',{httpOnly:true,path:'/',maxAge:0,sameSite:'lax'});
  return response;
}
