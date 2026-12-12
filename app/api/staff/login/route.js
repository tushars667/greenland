import { verifyStaffPassword, createStaffToken, staffCookieName } from '../../../../lib/staff-auth.js';
import { withStaffClient, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin, enforceRateLimit } from '../../../../lib/security.js';

export const runtime='nodejs';

export async function POST(request){
  try{
    assertSameOrigin(request);
    assertJsonRequest(request);
    const body=await request.json();

    await withStaffClient(async client=>{
      await enforceRateLimit(client,request,{
        action:'staff-login',limit:20,windowSeconds:15*60,
        message:'Too many login attempts. Please wait and try again.'
      });
    });

    const user=verifyStaffPassword(body.userKey,String(body.password || ''));
    if(!user) return Response.json({error:'Wrong user or password.'},{status:401});

    const token=createStaffToken(user);
    const response=Response.json({ok:true,user:{key:user.key,name:user.name,role:user.role}});
    response.cookies.set(staffCookieName,token,{
      httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:24*60*60
    });

    await withStaffClient(client=>writeStaffAudit(client,{
      session:{userKey:user.key,name:user.name,role:user.role},request,action:'LOGIN'
    })).catch(()=>null);

    return response;
  }catch(error){
    return Response.json({error:error.publicMessage || 'Could not sign in.'},{status:error.status || 400});
  }
}
