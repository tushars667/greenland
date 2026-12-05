import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createAdminToken, adminCookieName } from '../../../../lib/auth.js';
import { withClient, ensureSchema } from '../../../../lib/db.js';
import { assertJsonRequest, assertSameOrigin, enforceRateLimit, safeApiError } from '../../../../lib/security.js';

export async function POST(request){
  try{
    assertSameOrigin(request);
    assertJsonRequest(request,4096);
    const {password}=await request.json();

    await withClient(async client=>{
      await ensureSchema(client);
      await enforceRateLimit(client, request, {
        action:'admin-login', limit:8, windowSeconds:15*60,
        message:'Too many admin login attempts. Please wait 15 minutes and try again.'
      });
    });

    const expected=process.env.ADMIN_PASSWORD || '';
    if(!expected) throw new Error('ADMIN_PASSWORD is not configured');
    if(process.env.NODE_ENV==='production' && expected.length<12) throw new Error('ADMIN_PASSWORD must be at least 12 characters in production');

    const a=Buffer.from(String(password||''));
    const b=Buffer.from(expected);
    const ok=a.length===b.length && crypto.timingSafeEqual(a,b);
    if(!ok) return NextResponse.json({error:'Incorrect password'},{status:401,headers:{'Cache-Control':'no-store'}});

    const response=NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
    response.cookies.set(adminCookieName,createAdminToken(),{
      httpOnly:true,
      secure:process.env.NODE_ENV==='production',
      sameSite:'strict',
      path:'/',
      maxAge:86400
    });
    return response;
  }catch(error){
    const safe=safeApiError(error,'Admin login is temporarily unavailable.',500);
    return NextResponse.json({error:safe.message},{status:safe.status,headers:{'Cache-Control':'no-store'}});
  }
}
