import { getStaffSession } from '../../../../lib/staff-auth.js';
import { neon } from '@neondatabase/serverless';
import { websiteEnabled } from '../../../../lib/website.js';
import { assertJsonRequest, assertSameOrigin } from '../../../../lib/security.js';

function reply(data,status=200){
  return Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
}

function checkAccess(request){
  const session=getStaffSession(request);
  if(!session)return reply({error:'Sign in again.'},401);
  if(session.role!=='admin'||session.userKey!=='yash_vardhan'){
    return reply({error:'Only Yash can control the website.'},403);
  }
}

export async function GET(request){
  const denied=checkAccess(request);
  if(denied)return denied;
  try{
    return reply({enabled:await websiteEnabled()});
  }catch{
    return reply({error:'Unable to check website status.'},503);
  }
}

export async function PUT(request){
  const denied=checkAccess(request);
  if(denied)return denied;
  try{
    assertSameOrigin(request);
    assertJsonRequest(request,512);
    const body=await request.json();
    if(typeof body?.enabled!=='boolean')return reply({error:'Choose ON or OFF.'},400);
    const enabled=body.enabled;
    const sql=neon(process.env.DATABASE_URL);
    await sql`
      INSERT INTO app_settings(key,value) VALUES('website_enabled',${enabled?'on':'off'})
      ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()
    `;
    return reply({enabled});
  }catch(error){
    if(error instanceof SyntaxError)return reply({error:'Invalid request.'},400);
    return reply({error:error.publicMessage||'Unable to change website status.'},error.status||503);
  }
}
