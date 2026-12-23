import { neon } from '@neondatabase/serverless';
import { clientError } from './security.js';

export const hotelPhone = '+91 73403 16302';
export const bookingNotice = 'Online booking is temporarily unavailable. Call ' + hotelPhone + ' to book a room.';
const statusQuery = "SELECT value FROM app_settings WHERE key='website_enabled'";

// Use one uncached HTTP query on public page requests. A missing key means ON.
export async function websiteEnabled(client){
  try{
    const rows=client
      ? (await client.query(statusQuery)).rows
      : await neon(process.env.DATABASE_URL).query(statusQuery,[],{
          fetchOptions:{cache:'no-store',signal:AbortSignal.timeout(9000)}
        });
    return !rows.length || rows[0].value==='on';
  }catch(error){
    // A fresh installation creates app_settings on its first booking/admin request.
    if(error.code==='42P01')return true;
    throw error;
  }
}

// Also protect already-open booking tabs, without interrupting orders in payment.
export async function requireOnlineBooking(client){
  if(!await websiteEnabled(client))throw clientError(bookingNotice,503);
}
