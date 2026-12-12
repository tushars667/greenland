import { NextResponse } from 'next/server';
import { verifyStaffPassword, createStaffToken, staffCookieName } from '../../../../lib/staff-auth.js';
import { withStaffClient, writeStaffAudit, enforceStaffLoginRateLimit } from '../../../../lib/staff-db.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

export async function POST(request){
  try{
    assertSameOrigin(request);
    assertJsonRequest(request);
    const body=await request.json();

    await withStaffClient(async client=>{
      await enforceStaffLoginRateLimit(client,request,{
        limit:20,
        windowSeconds:15*60
      });
    });

    const user=verifyStaffPassword(body.userKey,String(body.password || ''));
    if(!user) return NextResponse.json(
      {error:'Wrong user or password.'},
      {status:401,headers:{'Cache-Control':'no-store'}}
    );

    const token=createStaffToken(user);
    const response=NextResponse.json(
      {ok:true,user:{key:user.key,name:user.name,role:user.role}},
      {headers:{'Cache-Control':'no-store'}}
    );

    response.cookies.set(staffCookieName,token,{
      httpOnly:true,
      secure:process.env.NODE_ENV==='production',
      sameSite:'strict',
      path:'/',
      maxAge:24*60*60
    });

    await withStaffClient(client=>writeStaffAudit(client,{
      session:{userKey:user.key,name:user.name,role:user.role},
      request,
      action:'LOGIN'
    })).catch(error=>console.error('Staff login audit failed:',error));

    return response;
  }catch(error){
    console.error('Staff login failed:',error);
    return NextResponse.json(
      {error:error.publicMessage || 'Could not sign in.'},
      {status:error.status || 500,headers:{'Cache-Control':'no-store'}}
    );
  }
}
