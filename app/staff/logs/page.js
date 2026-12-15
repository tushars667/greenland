'use client';
import { useEffect, useState } from 'react';

const USERS=[['','All users'],['rod_singh','Rod Singh'],['narendra','Narendra'],['kalu','Kalu'],['raju','Raju'],['krishan','Krishan'],['yash_vardhan','Yash Vardhan']];

function statusLabel(status){
  if(status==='HR') return 'HR';
  if(status==='NIGHT') return 'Night';
  if(status==='CO') return 'CO';
  return status || 'Available';
}

function actionLabel(log){
  const room=log.entity_type==='room' ? `Room ${log.entity_key}` : '';

  if(log.action==='LOGIN') return 'Logged in';
  if(log.action==='LOGOUT') return 'Logged out';
  if(log.action==='ROOM_HR') return `${room} · HR check-in`;
  if(log.action==='ROOM_NIGHT') return `${room} · Night check-in`;
  if(log.action==='ROOM_CHECKOUT') return `${room} · Checked out`;
  if(log.action==='ROOM_LATE_CHECKIN') return `${room} · Late check-in marked`;
  if(log.action==='ROOM_LATE_CHECKOUT') return `${room} · Late Checkout marked`;
  if(log.action==='NOTE_SAVE') return 'Booking note updated';
  if(log.action==='NOTE_CLEAR') return 'Booking note cleared';
  if(log.action==='EXPENSE_SAVE') return 'Expense updated';
  if(log.action==='EXPENSE_CLEAR') return 'Expense cleared';
  if(String(log.action||'').startsWith('UNDO_')) return `Undo · ${String(log.action).slice(5).replaceAll('_',' ')}`;

  return String(log.action||'').replaceAll('_',' ');
}

function valueSummary(log,data){
  if(!data) return '-';

  if(log.entity_type==='room'){
    const bits=[statusLabel(data.status)];

    if(data.serial_no) bits.push(`Sr. No. ${data.serial_no}`);
    if(data.late_checkin) bits.push(`Late check-in${data.late_checkin_serial_no?` · Sr. No. ${data.late_checkin_serial_no}`:''}`);
    if(data.late_checkout) bits.push('Late Checkout');

    return bits.join(' · ');
  }

  if(log.entity_type==='note'){
    const category=data.category==='super_deluxe'?'Super Deluxe':'Deluxe';
    const name=data.guest_name || 'No name';
    const number=data.guest_count ? `Number ${data.guest_count}` : 'No number';
    const room=data.room_no ? `Room ${data.room_no}` : 'No room';

    return `${category} · ${name} · ${number} · ${room}`;
  }

  if(log.entity_type==='expense'){
    const note=data.note || 'No note';
    const amount=data.amount===null || data.amount===undefined
      ? 'No amount'
      : `₹${Number(data.amount).toLocaleString('en-IN',{maximumFractionDigits:2})}`;

    return `${note} · ${amount}`;
  }

  return '-';
}

function targetLabel(log){
  if(log.entity_type==='room') return `Room ${log.entity_key}`;

  if(log.entity_type==='note'){
    const [category,slot]=String(log.entity_key||'').split(':');
    return `${category==='super_deluxe'?'Super Deluxe':'Deluxe'} · Row ${slot||'-'}`;
  }

  if(log.entity_type==='expense') return `Expense · Row ${log.entity_key||'-'}`;

  return '-';
}

function deviceLabel(ua){
  const text=String(ua||'');
  let device='Device';

  if(/iPhone/i.test(text)) device='iPhone';
  else if(/iPad/i.test(text)) device='iPad';
  else if(/Android/i.test(text)) device='Android';
  else if(/Windows/i.test(text)) device='Windows';
  else if(/Macintosh|Mac OS X/i.test(text)) device='Mac';

  let browser='';

  if(/CriOS/i.test(text)) browser='Chrome';
  else if(/Chrome/i.test(text)) browser='Chrome';
  else if(/Safari/i.test(text)) browser='Safari';
  else if(/Firefox/i.test(text)) browser='Firefox';

  return browser ? `${device} · ${browser}` : device;
}

function formatDateOnly(value){
  if(!value) return '-';

  const d=new Date(`${String(value).slice(0,10)}T00:00:00`);
  if(Number.isNaN(d.getTime())) return String(value);

  return d.toLocaleDateString('en-IN',{
    day:'2-digit',
    month:'short',
    year:'numeric'
  });
}

export default function StaffLogsPage(){
  const [logs,setLogs]=useState([]);
  const [date,setDate]=useState('');
  const [user,setUser]=useState('');
  const [error,setError]=useState('');

  async function load(){
    setError('');

    const qs=new URLSearchParams();
    if(date)qs.set('date',date);
    if(user)qs.set('user',user);

    const r=await fetch(`/api/staff/logs?${qs}`,{cache:'no-store'});
    const d=await r.json();

    if(r.status===401){
      window.location.href='/staff';
      return;
    }

    if(!r.ok){
      setError(d.error||'Could not load logs');
      return;
    }

    setLogs(d.logs||[]);
  }

  useEffect(()=>{load()},[]);

  return <div className="staff-logs-page">
    <div className="logs-head">
      <div>
        <div className="staff-ganesh" style={{textAlign:'left'}}>|| श्री गणेश ||</div>
        <h2 style={{margin:'6px 0 0'}}>Staff Activity Logs</h2>
      </div>

      <a className="staff-btn light" href="/staff">Back to staff</a>
    </div>

    {error&&<div className="staff-error">{error}</div>}

    <div className="logs-filters">
      <input className="staff-date" type="date" value={date} onChange={e=>setDate(e.target.value)}/>

      <select className="staff-input" style={{width:190}} value={user} onChange={e=>setUser(e.target.value)}>
        {USERS.map(([k,n])=><option key={k} value={k}>{n}</option>)}
      </select>

      <button className="staff-btn" onClick={load}>Show</button>
    </div>

    <div className="logs-table-wrap">
      <table className="logs-table human-logs">
        <thead>
          <tr>
            <th>Time</th>
            <th>User</th>
            <th>What happened</th>
            <th>Date / Target</th>
            <th>Before</th>
            <th>After</th>
            <th>IP / Device</th>
          </tr>
        </thead>

        <tbody>
          {logs.map(log=>
            <tr key={log.id}>
              <td>
                <strong>
                  {new Date(log.created_at).toLocaleDateString('en-IN',{
                    timeZone:'Asia/Kolkata',
                    day:'2-digit',
                    month:'2-digit',
                    year:'numeric'
                  })}
                </strong>

                <div>
                  {new Date(log.created_at).toLocaleTimeString('en-IN',{
                    timeZone:'Asia/Kolkata',
                    hour:'2-digit',
                    minute:'2-digit',
                    second:'2-digit'
                  })}
                </div>

                {log.undone_at&&<div className="log-undone">UNDONE</div>}
              </td>

              <td>
                <strong>{log.user_name}</strong>
                <div className="log-muted">{log.user_role==='admin'?'Admin':'Staff'}</div>
              </td>

              <td><strong>{actionLabel(log)}</strong></td>

              <td>
                <strong>{formatDateOnly(log.work_date)}</strong>
                <div className="log-muted">{targetLabel(log)}</div>
              </td>

              <td><div className="log-value">{valueSummary(log,log.before_data)}</div></td>
              <td><div className="log-value">{valueSummary(log,log.after_data)}</div></td>

              <td>
                <strong>{log.ip||'-'}</strong>
                <div className="log-muted">{deviceLabel(log.user_agent)}</div>
              </td>
            </tr>
          )}

          {!logs.length&&
            <tr>
              <td colSpan="7" style={{textAlign:'center',padding:30}}>No activity found.</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  </div>
}
