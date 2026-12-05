import { isAdminRequest } from '../../../../lib/auth.js';
import {
  sendHotelBookingWhatsAppAlert,
  getMsg91Diagnostics
} from '../../../../lib/msg91.js';

export const runtime = 'nodejs';

export async function POST(request) {
  if (!isAdminRequest(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const diagnostics = getMsg91Diagnostics();

  if (!diagnostics.enabled) {
    return Response.json(
      { ok:false, diagnostics, error:'MSG91 is disabled' },
      { status:400 }
    );
  }

  try {
    const result = await sendHotelBookingWhatsAppAlert({
      code: 'GL-WHATSAPP-TEST',
      guest_name: 'Test Guest',
      guest_phone: '9999999999',
      check_in: '2026-12-07',
      check_out: '2026-12-08',
      room_count: 1,
      room_name: 'Deluxe',
      room_type: 'deluxe',
      guest_count: 2,
      amount_paid: 1500,
      payment_due: 1500
    });

    return Response.json({ ok:true, diagnostics, result });
  } catch (error) {
    console.error('MSG91 admin test failed:', error);

    return Response.json(
      {
        ok:false,
        diagnostics,
        error:error?.message || 'MSG91 test failed'
      },
      { status:500 }
    );
  }
}