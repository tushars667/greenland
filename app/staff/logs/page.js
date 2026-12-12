'use client';
import { useEffect, useState } from 'react';

const USERS=[['','All users'],['rod_singh','Rod Singh'],['narendra','Narendra'],['kalu','Kalu'],['raju','Raju'],['krishan','Krishan'],['yash_vardhan','Yash Vardhan']];

export default function StaffLogsPage(){
  const [logs,setLogs]=useState([]);const [date,setDate]=useState('');const [user,setUser]=useState('');const [error,setError]=useState('');
  async function load(){
    setError('');
    const qs=new URLSearchParams();if(date)qs.set('date',date);if(user)qs.set('user',user);
    const r=await fetch(`/api/staff/logs?${qs}`,{cache:'no-store'});const d=await r.json();
    if(r.status===401){window.location.href='/staff';return;}
    if(!r.ok){setError(d.error||'Could not load logs');return;}
    setLogs(d.logs||[]);
  }
  useEffect(()=>{load()},[]);
  return <div className="staff-logs-page">
    <div className="logs-head"><div><div className="staff-ganesh" style={{textAlign:'left'}}>|| श्री गणेश ||</div><h2 style={{margin:'6px 0 0'}}>Staff Activity Logs</h2></div><a className="staff-btn light" href="/staff">Back to staff</a></div>
    {error&&<div className="staff-error">{error}</div>}
    <div className="logs-filters"><input className="staff-date" type="date" value={date} onChange={e=>setDate(e.target.value)}/><select className="staff-input" style={{width:190}} value={user} onChange={e=>setUser(e.target.value)}>{USERS.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select><button className="staff-btn" onClick={load}>Show</button></div>
    <table className="logs-table"><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Date / Target</th><th>Before</th><th>After</th><th>IP / Device</th></tr></thead><tbody>
      {logs.map(log=><tr key={log.id}>
        <td>{new Date(log.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}{log.undone_at&&<div style={{color:'#a33b32',fontWeight:800}}>UNDONE</div>}</td>
        <td><strong>{log.user_name}</strong><br/><span>{log.user_role}</span></td>
        <td><strong>{log.action}</strong><br/><span>{log.entity_type||''} {log.entity_key||''}</span></td>
        <td>{log.work_date||'-'}<br/>{log.entity_key||''}</td>
        <td><pre className="log-json">{log.before_data?JSON.stringify(log.before_data,null,2):'-'}</pre></td>
        <td><pre className="log-json">{log.after_data?JSON.stringify(log.after_data,null,2):'-'}</pre></td>
        <td>{log.ip||'-'}<br/><span style={{fontSize:10}}>{log.user_agent||'-'}</span></td>
      </tr>)}
    </tbody></table>
  </div>
}
