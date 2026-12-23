import { requireOnlineBooking } from '../../../lib/website.js';
import { withClient, ensureSchema, expireOldHolds } from '../../../lib/db.js';
import { quoteRoom, getBreakfastPrice } from '../../../lib/pricing.js';
import { enforceRateLimit, safeApiError } from '../../../lib/security.js';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const input = {
      checkIn:url.searchParams.get('checkIn'),
      checkOut:url.searchParams.get('checkOut'),
      rooms:Number(url.searchParams.get('rooms') || 1),
      guests:Number(url.searchParams.get('guests') || 2)
    };

    const data = await withClient(async client => {
      await requireOnlineBooking(client);
      await ensureSchema(client);
      await enforceRateLimit(client, request, {
        action:'availability', limit:120, windowSeconds:60,
        message:'Too many availability checks. Please wait a minute and try again.'
      });
      await expireOldHolds(client);
      const [deluxe, superDeluxe, breakfastPrice] = await Promise.all([
        quoteRoom(client,{...input,roomType:'deluxe'}),
        quoteRoom(client,{...input,roomType:'super_deluxe'}),
        getBreakfastPrice(client)
      ]);
      return { deluxe, superDeluxe, breakfastPrice };
    });

    return Response.json(data,{headers:{'Cache-Control':'no-store'}});
  } catch (error) {
    const safe=safeApiError(error,'Could not check availability right now.',503);
    return Response.json({ error:safe.message }, { status:safe.status, headers:{'Cache-Control':'no-store'} });
  }
}
