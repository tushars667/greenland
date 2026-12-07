'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PrettyDateField } from '../components/PrettyDateField.js';
import { HOTEL_CHECK_IN_TIME, HOTEL_CHECK_OUT_TIME } from '../../lib/stay-rules.js';

const tomorrow=(offset=1)=>{const d=new Date();d.setDate(d.getDate()+offset);const y=d.getFullYear();const m=String(d.getMonth()+1).padStart(2,'0');const day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`};

export default function BookPage(){
  const router=useRouter();
  const [search,setSearch]=useState({checkIn:tomorrow(1),checkOut:tomorrow(2),rooms:1,guests:2});
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');

  async function continueBooking(e){
    e.preventDefault();
    setLoading(true);setError('');
    try{
      const qs=new URLSearchParams(Object.entries(search).map(([k,v])=>[k,String(v)]));
      const r=await fetch(`/api/availability?${qs}`,{cache:'no-store'});
      const data=await r.json();
      if(!r.ok) throw new Error(data.error||'Could not check availability');
      if(!data.deluxe?.available && !data.superDeluxe?.available) throw new Error('No rooms are available for the selected stay.');
      router.push(`/book/rooms?${qs.toString()}`);
    }catch(e){setError(e.message)}finally{setLoading(false)}
  }

  const maxGuests=Math.min(30,Number(search.rooms)*3);

  return <div className="shell">
    <header className="topbar">
      <a className="brand" href="/"><img src="/assets/original-logo-card.webp" alt="Greenland"/><span className="brand-copy"><strong>GREENLAND</strong><small>Hotel & Restaurant · Udaipur</small></span></a>
      <div className="toplinks"><a className="btn ghost hide-mobile" href="/">Back to hotel</a><a className="btn secondary" href="tel:+917340316302">Call</a></div>
    </header>
    <main className="page">
      <div className="hero-copy">
        <div className="eyebrow">Step 1 of 3 · Stay details</div>
        <h1>When are you staying?</h1>
        <p className="muted">Choose your dates, rooms and total guests. Online booking is for overnight stays only.</p>
      </div>

      <form className="card search-card" onSubmit={continueBooking}>
        <div className="form-grid">
          <PrettyDateField label="Check-in" min={tomorrow(0)} value={search.checkIn} onChange={e=>setSearch({...search,checkIn:e.target.value})}/>
          <PrettyDateField label="Check-out" min={search.checkIn||tomorrow(1)} value={search.checkOut} onChange={e=>setSearch({...search,checkOut:e.target.value})}/>
          <div className="field"><label>Rooms</label><select className="select" value={search.rooms} onChange={e=>{const rooms=Number(e.target.value);setSearch({...search,rooms,guests:Math.min(Number(search.guests),rooms*3)})}}>{Array.from({length:10},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></div>
          <div className="field"><label>Guests</label><select className="select" value={search.guests} onChange={e=>setSearch({...search,guests:Number(e.target.value)})}>{Array.from({length:maxGuests},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></div>
        </div>
        <div className="notice" style={{marginTop:16}}>
          Check-in <strong>{HOTEL_CHECK_IN_TIME}</strong> · Check-out <strong>{HOTEL_CHECK_OUT_TIME}</strong> · Maximum 3 guests per room.
        </div>
        {error&&<div className="error" style={{marginTop:14}}>{error}</div>}
        <div style={{display:'flex',justifyContent:'flex-end',marginTop:18}}>
          <button className="btn" disabled={loading}>{loading?'Checking…':'Next · Choose room'}</button>
        </div>
      </form>
    </main>
  </div>
}
