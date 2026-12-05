import { withClient, ensureSchema } from '../../../../lib/db.js';
import { loadBookingByCode } from '../../../../lib/booking.js';
import { createReceiptPdf } from '../../../../lib/receipt.js';
import { enforceRateLimit, safeApiError } from '../../../../lib/security.js';
export const runtime='nodejs';
export async function GET(request,context){
  try{
    const {code}=await context.params;
    if(typeof code!=='string' || code.length>64 || !/^GL-[A-Z0-9-]+$/i.test(code)) return new Response('Not found',{status:404});
    const booking=await withClient(async client=>{
      await ensureSchema(client);
      await enforceRateLimit(client,request,{action:'receipt',limit:60,windowSeconds:60,message:'Too many receipt requests. Please try again shortly.'});
      return loadBookingByCode(client,code);
    });
    if(!booking) return new Response('Not found',{status:404});
    const pdf=await createReceiptPdf(booking);
    return new Response(pdf,{headers:{'Content-Type':'application/pdf','Content-Disposition':`inline; filename="${booking.code}-receipt.pdf"`,'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
  }catch(error){
    const safe=safeApiError(error,'Could not generate receipt right now.',500);
    return new Response(safe.message,{status:safe.status,headers:{'Cache-Control':'no-store'}});
  }
}
