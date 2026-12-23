import { NextResponse } from 'next/server';
import { websiteEnabled, hotelPhone } from './lib/website.js';

// Keep staff, administration, existing receipts and payment callbacks reachable.
export const config={matcher:['/','/index.html','/book/:path*']};

export async function proxy(){
  try{
    if(await websiteEnabled()){
      const response=NextResponse.next();
      response.headers.set('Cache-Control','private, no-store');
      return response;
    }
  }catch{
    console.error('Website status unavailable. Showing phone booking page.');
  }
  return new Response(maintenancePage,{
    status:503,
    headers:{
      'Content-Type':'text/html; charset=utf-8',
      'Cache-Control':'private, no-store',
      'Retry-After':'300'
    }
  });
}

const maintenancePage=`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Book by phone | Hotel Greenland Udaipur</title>
<link rel="icon" href="/favicon.png">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:22px;background:#103932;color:#123b34;font:16px/1.55 system-ui,sans-serif}
main{background:#fffaf0;width:min(100%,850px);display:grid;grid-template-columns:42% 1fr;overflow:hidden;border-radius:22px;box-shadow:0 20px 65px #001f1b55}
img{height:100%;width:100%;object-fit:cover;min-height:0}
section{padding:clamp(26px,5vw,52px)}
header{font:600 22px Georgia,serif}
small{display:block;font:600 11px system-ui;letter-spacing:.25em;margin-top:6px}
hr{width:42px;margin:28px 0;border:none;border-top:2px solid #b29761}
h1{text-wrap:balance;font:normal clamp(32px,4vw,45px)/1.1 Georgia,serif;letter-spacing:-.03em;margin:0}
p{margin:18px 0 24px;color:#425852}
a{background:#104a3c;border-radius:12px;display:flex;flex-direction:column;align-items:center;color:white;text-decoration:none;padding:12px 6px;font-size:14px}
strong{font-size:clamp(18px,4vw,22px)}
a:hover,a:focus-visible{background:#17624f}
@media(max-width:660px){body{padding:16px}main{grid-template-columns:1fr;max-width:440px}img{height:clamp(120px,24svh,210px)}hr{margin:20px 0}section{padding:25px}}
</style></head>
<body><main>
<img src="/assets/hotel-exterior.webp" alt="Hotel Greenland in Udaipur">
<section><header>Hotel Greenland<small>UDAIPUR</small></header><hr>
<h1>Book your room by phone</h1>
<p>Our website is under maintenance. The hotel is open. Call reception to check availability and book your stay.</p>
<a href="tel:${hotelPhone.replaceAll(' ','')}">Call reception<strong>${hotelPhone}</strong></a>
</section></main></body></html>`;
