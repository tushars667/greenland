'use client';
import { useEffect, useState } from 'react';
import { PrettyDateField, PrettyMonthField } from '../components/PrettyDateField.js';
import { formatHotelDate } from '../../lib/date-format.js';
import { formatCheckIn, formatCheckOut, formatIndianPhone, guestAgeSummary, publicBookingReference } from '../../lib/stay-rules.js';
const money=n=>`₹${Number(n||0).toLocaleString('en-IN')}`;
const thisMonth=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`};

export default function AdminPage(){
  const [authed,setAuthed]=useState(null);const [password,setPassword]=useState('');const [error,setError]=useState('');
  const [tab,setTab]=useState('availability');const [month,setMonth]=useState(thisMonth());const [inventory,setInventory]=useState([]);const [summary,setSummary]=useState(null);const [bookings,setBookings]=useState([]);const [settings,setSettings]=useState(null);const [saving,setSaving]=useState(false);
  const [bulk,setBulk]=useState({startDate:'',endDate:'',deluxe:{available:20,price:1500,extraGuestPrice:0},super_deluxe:{available:4,price:2500,extraGuestPrice:0}});

  async function api(url,opts){const r=await fetch(url,{cache:'no-store',...opts});const d=await r.json().catch(()=>({}));if(r.status===401){setAuthed(false);throw new Error('Unauthorized')}if(!r.ok)throw new Error(d.error||'Request failed');setAuthed(true);return d}
  async function loadAll(){try{const [s,i,b,st]=await Promise.all([api('/api/admin/summary'),api(`/api/admin/inventory?month=${month}`),api('/api/admin/bookings'),api('/api/admin/settings')]);setSummary(s);setInventory(i.rows);setBookings(b.rows);setSettings(st)}catch(e){if(e.message!=='Unauthorized')setError(e.message)}}
  useEffect(()=>{loadAll()},[month]);

  async function login(e){e.preventDefault();setError('');const r=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const d=await r.json();if(!r.ok){setError(d.error);return}setAuthed(true);setPassword('');loadAll()}
  async function logout(){await fetch('/api/admin/logout',{method:'POST'});setAuthed(false)}
  async function saveBulk(){setSaving(true);setError('');try{await api('/api/admin/inventory',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(bulk)});await loadAll()}catch(e){setError(e.message)}finally{setSaving(false)}}
  async function saveDay(date,type,row){
    const payload={startDate:date,endDate:date};payload[type]={available:Number(row.available),price:Number(row.price),extraGuestPrice:Number(row.extra_guest_price)};
    setSaving(true);setError('');try{await api('/api/admin/inventory',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});await loadAll()}catch(e){setError(e.message)}finally{setSaving(false)}
  }
  async function saveSettings(){setSaving(true);setError('');try{await api('/api/admin/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(settings)});await loadAll()}catch(e){setError(e.message)}finally{setSaving(false)}}

  if(authed===false) return <div className="login-wrap"><form className="login-card" onSubmit={login}><img src="/assets/original-logo-card.webp"/><div className="eyebrow">Hotel admin</div><h2 style={{marginTop:8}}>Greenland control panel</h2><p className="muted">Availability, pricing and website bookings.</p>{error&&<div className="error">{error}</div>}<div className="field" style={{marginTop:16}}><label>Password</label><input autoFocus type="password" className="input" value={password} onChange={e=>setPassword(e.target.value)}/></div><button className="btn" style={{width:'100%',marginTop:16}}>Sign in</button></form></div>;
  if(authed===null) return <div className="login-wrap"><div className="login-card"><p>Loading admin…</p></div></div>;

  return <div className="admin-shell"><header className="admin-top"><div><strong>GREENLAND</strong><div style={{fontSize:11,opacity:.7}}>Booking Admin · Udaipur</div></div><div style={{display:'flex',gap:8}}><a className="btn secondary" href="/book" target="_blank">Open booking site</a><button className="btn ghost" style={{color:'white',borderColor:'rgba(255,255,255,.25)'}} onClick={logout}>Log out</button></div></header>
    <main className="admin-page">
      {error&&<div className="error" style={{marginBottom:14}}>{error}</div>}
      <div className="tabs">{[['availability','Availability & Pricing'],['dashboard','Dashboard'],['bookings','Bookings'],['settings','Settings']].map(([id,label])=><button key={id} className={`tab ${tab===id?'active':''}`} onClick={()=>setTab(id)}>{label}</button>)}</div>

      {tab==='dashboard'&&summary&&<><div className="kpis"><div className="kpi"><span>Arrivals today</span><strong>{summary.today.arrivals}</strong></div><div className="kpi"><span>Departures today</span><strong>{summary.today.departures}</strong></div><div className="kpi"><span>Confirmed bookings</span><strong>{summary.today.confirmed_total}</strong></div><div className="kpi"><span>Payments received</span><strong>{money(summary.today.paid_total)}</strong></div></div><div className="card"><h3>Upcoming stays</h3><div className="booking-list" style={{marginTop:12}}>{summary.upcoming.map(b=><BookingItem key={b.code} b={b}/>)}</div></div></>}

      {tab==='availability'&&<>
        <div className="card" style={{marginBottom:16}}><div className="toolbar"><div><div className="eyebrow">Bulk update</div><h3 style={{marginTop:6}}>Set a date range</h3><div className="muted">Set base room rates before GST. The booking site automatically adds 5% GST and collects 30% advance online.</div></div></div><div className="grid2"><div><div className="grid2"><PrettyDateField label="From" value={bulk.startDate} onChange={e=>setBulk({...bulk,startDate:e.target.value,endDate:bulk.endDate||e.target.value})}/><PrettyDateField label="To" value={bulk.endDate} min={bulk.startDate||undefined} onChange={e=>setBulk({...bulk,endDate:e.target.value})}/></div></div><div></div></div>
          <div className="grid2" style={{marginTop:14}}><RoomBulk title="Deluxe" max={20} value={bulk.deluxe} onChange={v=>setBulk({...bulk,deluxe:v})}/><RoomBulk title="Super Deluxe" max={4} value={bulk.super_deluxe} onChange={v=>setBulk({...bulk,super_deluxe:v})}/></div><button className="btn" style={{marginTop:16}} disabled={saving||!bulk.startDate||!bulk.endDate} onClick={saveBulk}>{saving?'Saving…':'Apply to selected dates'}</button></div>
        <div className="toolbar"><div><h3>Daily availability</h3><div className="muted">Booked/held rooms are automatic. Edit the final available count you want the website to sell.</div></div><PrettyMonthField label="Month" value={month} onChange={e=>setMonth(e.target.value)}/></div>
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>Category</th><th>Booked</th><th>Available online</th><th>Base rate 1–2 guests / night</th><th>3rd guest / night</th><th></th></tr></thead><tbody>{inventory.map(row=><InventoryRow key={`${row.stay_date}-${row.room_type}`} row={row} saving={saving} onSave={saveDay}/>)}</tbody></table></div>
      </>}

      {tab==='bookings'&&<div className="card"><div className="toolbar"><div><h3>Website bookings</h3><div className="muted">Razorpay Payment ID is the primary guest-facing booking reference. New bookings collect 30% online advance; the remaining balance is due at check-in.</div></div></div><div className="booking-list">{bookings.map(b=><BookingItem key={b.code} b={b}/>)}</div></div>}

      {tab==='settings'&&settings&&<div className="card">
        <div className="eyebrow">Defaults</div><h2 style={{marginTop:7}}>Hotel booking settings</h2>
        <p className="muted">These room values apply whenever a date does not have a custom override.</p>

        <div className="grid2">{settings.roomTypes.map(rt=><div className="card" key={rt.id} style={{boxShadow:'none'}}><h3>{rt.name}</h3><p className="muted">Inventory fixed at <strong>{rt.total_rooms}</strong> rooms · max 3 guests/room.</p><div className="field"><label>Default base price for 1–2 guests (before 5% GST)</label><input className="input" type="number" min="0" value={rt.default_price} onChange={e=>setSettings({...settings,roomTypes:settings.roomTypes.map(x=>x.id===rt.id?{...x,default_price:Number(e.target.value)}:x)})}/></div><div className="field" style={{marginTop:12}}><label>Default 3rd-guest charge</label><input className="input" type="number" min="0" value={rt.default_extra_guest_price} onChange={e=>setSettings({...settings,roomTypes:settings.roomTypes.map(x=>x.id===rt.id?{...x,default_extra_guest_price:Number(e.target.value)}:x)})}/></div></div>)}</div>

        <div className="card" style={{boxShadow:'none',marginTop:18,maxWidth:560}}>
          <h3>Breakfast</h3>
          <p className="muted">Charged per selected guest, per night when the guest adds breakfast.</p>
          <div className="field"><label>Breakfast price per guest / night</label><input className="input" type="number" min="0" value={settings.breakfastPrice??0} onChange={e=>setSettings({...settings,breakfastPrice:Number(e.target.value)})}/></div>
        </div>

        <div className="notice" style={{marginTop:18}}>Room rates entered here are before GST. The booking site adds 5% GST, collects 30% advance online, and shows the remaining 70% as due at check-in. Confirmed website bookings are non-refundable.</div>
        <button className="btn" style={{marginTop:18}} disabled={saving} onClick={saveSettings}>{saving?'Saving…':'Save defaults'}</button>
      </div>}
    </main>
  </div>
}

function BookingItem({b}){
  const ref=publicBookingReference(b);
  return <div className="booking-item">
    <div><div className="booking-code">{ref||b.code}</div>{b.razorpay_payment_id&&<div className="muted" style={{fontSize:11}}>Internal: {b.code}</div>}<strong>{b.guest_name}</strong><div className="muted">{formatIndianPhone(b.guest_phone)}</div></div>
    <div>{formatCheckIn(b.check_in)}<br/><span className="muted">to {formatCheckOut(b.check_out)}</span></div>
    <div>{b.room_count} × {b.room_name}<br/><span className="muted">{guestAgeSummary(b)}</span>{b.breakfast_selected&&<><br/><span className="muted">Breakfast included</span></>}</div>
    <div><span className={`status ${String(b.status).toLowerCase()}`}>{b.status}</span><br/><strong>Advance {money(b.amount_paid)}</strong><br/><span className="muted">Total {money(b.nightly_total)}</span><br/><span className="muted">Balance {money(Math.max(0,Number(b.nightly_total||0)-Number(b.amount_paid||0)))}</span></div>
  </div>
}

function RoomBulk({title,max,value,onChange}){return <div className="card" style={{boxShadow:'none'}}><h3>{title}</h3><div className="grid3"><div className="field"><label>Available rooms</label><input className="input" type="number" min="0" max={max} value={value.available} onChange={e=>onChange({...value,available:Number(e.target.value)})}/></div><div className="field"><label>Price 1–2 guests</label><input className="input" type="number" min="0" value={value.price} onChange={e=>onChange({...value,price:Number(e.target.value)})}/></div><div className="field"><label>3rd guest</label><input className="input" type="number" min="0" value={value.extraGuestPrice} onChange={e=>onChange({...value,extraGuestPrice:Number(e.target.value)})}/></div></div></div>}
function InventoryRow({row,saving,onSave}){const [v,setV]=useState({available:row.available,price:row.price,extra_guest_price:row.extra_guest_price});useEffect(()=>setV({available:row.available,price:row.price,extra_guest_price:row.extra_guest_price}),[row.available,row.price,row.extra_guest_price]);return <tr><td>{formatHotelDate(row.stay_date)}</td><td><strong>{row.name}</strong><div className="muted">Max {row.total_rooms}</div></td><td>{row.booked}</td><td><input className="mini-input" type="number" min="0" max={Math.max(0,row.total_rooms-row.booked)} value={v.available} onChange={e=>setV({...v,available:e.target.value})}/></td><td>₹ <input className="mini-input mini-price" type="number" min="0" value={v.price} onChange={e=>setV({...v,price:e.target.value})}/></td><td>₹ <input className="mini-input mini-price" type="number" min="0" value={v.extra_guest_price} onChange={e=>setV({...v,extra_guest_price:e.target.value})}/></td><td><button className="btn" style={{minHeight:38,padding:'0 13px'}} disabled={saving} onClick={()=>onSave(String(row.stay_date).slice(0,10),row.room_type,v)}>Save</button></td></tr>}
