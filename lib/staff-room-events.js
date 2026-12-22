// The room chart and the printed register must use the same stay boundaries.
export async function readRoomEvents(client,date){
  const {rows}=await client.query(`
    SELECT entity_key AS room_no, action, before_data, after_data, created_at
    FROM staff_audit_logs
    WHERE work_date=$1::date
      AND entity_type='room'
      AND action IN ('ROOM_HR','ROOM_NIGHT','ROOM_CHECKOUT','ROOM_LATE_CHECKIN')
      AND undone_at IS NULL
    ORDER BY created_at ASC, id ASC
  `,[date]);

  // Older clients could log two starts without a checkout. Keep the last
  // state of that stay. A checkout always permits reuse, even with the same Sr. No.
  const open=new Map();
  const events=[];
  for(const row of rows){
    const room=row.room_no;
    if(row.action==='ROOM_CHECKOUT'){
      open.delete(room);
    }else if(row.action==='ROOM_HR'||row.action==='ROOM_NIGHT'){
      if(open.has(room)) events[open.get(room)]=null;
      open.set(room,events.length);
    }
    events.push(row);
  }
  return events.filter(Boolean);
}
