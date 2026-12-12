import { NextResponse } from 'next/server';
import { getStaffSession, staffCookieName } from '../../../../lib/staff-auth.js';
import { withStaffClient, writeStaffAudit } from '../../../../lib/staff-db.js';
import { assertSameOrigin } from '../../../../lib/security.js';

export const runtime='nodejs';

export async function POST(request){
  try{
    assertSameOrigin(request);
  }catch{
    return NextResponse.json({error:'Request origin rejected.'},{status:403});
  }

  const session=getStaffSession(request);
  if(session){
    await withStaffClient(client=>writeStaffAudit(client,{
      session,
      request,
      action:'LOGOUT'
    })).catch(error=>console.error('Staff logout audit failed:',error));
  }

  const response=NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
  response.cookies.set(staffCookieName,'',{
    httpOnly:true,
    secure:process.env.NODE_ENV==='production',
    sameSite:'strict',
    path:'/',
    maxAge:0
  });
  return response;
}
