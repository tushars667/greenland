import { NextResponse } from 'next/server';
import { adminCookieName } from '../../../../lib/auth.js';
import { assertSameOrigin } from '../../../../lib/security.js';
export async function POST(request){
  try{assertSameOrigin(request);}catch{return NextResponse.json({error:'Request origin rejected.'},{status:403});}
  const response=NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
  response.cookies.set(adminCookieName,'',{
    path:'/',
    maxAge:0,
    httpOnly:true,
    secure:process.env.NODE_ENV==='production',
    sameSite:'strict'
  });
  return response;
}
