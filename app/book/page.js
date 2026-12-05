'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PrettyDateField } from '../components/PrettyDateField.js';

const money=n=>`₹${Number(n||0).toLocaleString('en-IN')}`;
const tomorrow=(offset=1)=>{const d=new Date();d.setDate(d.getDate()+offset);const y=d.getFullYear();const m=String(d.getMonth()+1).padStart(2,'0');const day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`};

export default function BookPage(){
  const router=useRouter();
  const [search,setSearch]=useState({checkIn:tomorrow(1),checkOut:tomorrow(2),rooms:1,guests:2});
  const [quotes,setQuotes]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');

  async function checkAvailability(e){
    e?.preventDefault();
    setLoading(true);setError('');setQuotes(null);
    try{
      const qs=new URLSearchParams(Object.entries(search).map(([k,v])=>[k,String(v)]));
      const r=await fetch(`/api/availability?${qs}`,{cache:'no-store'});
      const data=await r.json();
      if(!r.ok) throw new Error(data.error||'Could not check availability');
      setQuotes(data);
    }catch(e){setError(e.message)}finally{setLoading(false)}
  }

  useEffect(()=>{ checkAvailability(null); },[]);

  function chooseRoom(roomType){
    const qs=new URLSearchParams({
      checkIn:search.checkIn,
      checkOut:search.checkOut,
      rooms:String(search.rooms),
      guests:String(search.guests),
      roomType
    });
    router.push(`/book/details?${qs.toString()}`);
  }

  return <div className="shell">
    <header className="topbar">
      <a className="brand" href="/"><img src="/assets/original-logo-card.webp" alt="Greenland"/><span className="brand-copy"><strong>GREENLAND</strong><small>Hotel & Restaurant · Udaipur</small></span></a>
      <div className="toplinks"><a className="btn ghost hide-mobile" href="/">Back to hotel</a><a className="btn secondary" href="tel:+917340316302">Call</a></div>
    </header>
    <main className="page">
      <div className="hero-copy"><div className="eyebrow">Direct booking · Overnight stays</div><h1>Book your stay.</h1><p className="muted">Live availability and hotel-direct rates. Online booking is for overnight stays only; hourly stays can still be arranged directly by phone or WhatsApp.</p></div>
      <form className="card search-card" onSubmit={checkAvailability}>
        <div className="form-grid">
          <PrettyDateField label="Check-in" min={tomorrow(0)} value={search.checkIn} onChange={e=>setSearch({...search,checkIn:e.target.value})}/>
          <PrettyDateField label="Check-out" min={search.checkIn||tomorrow(1)} value={search.checkOut} onChange={e=>setSearch({...search,checkOut:e.target.value})}/>
          <div className="field"><label>Rooms</label><select className="select" value={search.rooms} onChange={e=>{const rooms=Number(e.target.value);setSearch({...search,rooms,guests:Math.min(Number(search.guests),rooms*3)})}}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></div>
          <div className="field"><label>Guests</label><select className="select" value={search.guests} onChange={e=>setSearch({...search,guests:Number(e.target.value)})}>{Array.from({length:Math.max(3,Number(search.rooms)*3)},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></div>
        </div>
        <div style={{marginTop:16}}><button className="btn" disabled={loading}>{loading?'Checking…':'Check availability'}</button></div>
      </form>
      {error&&<div className="error" style={{marginTop:16}}>{error}</div>}

      {quotes&&<section className="step">
        <div className="eyebrow" style={{marginBottom:12}}>Choose your room</div>
        <div className="grid2">
          {[['deluxe',quotes.deluxe,'/delux_1.JPG'],['super_deluxe',quotes.superDeluxe,'/super_delux_1.JPG']].map(([id,q,img])=><article className="card room-card" key={id}>
            <img src={img} alt={q.roomName}/><div className="room-body"><div className="room-top"><div><span className="pill">{q.minAvailable} available across your stay</span><h3 style={{marginTop:10}}>{q.roomName}</h3><div className="muted">Up to 2 guests per room included · max 3 guests/room</div></div><div className="price-big">{money(q.total)}</div></div>
            <div className="breakdown"><div className="breakdown-row"><span>{q.roomCount} room(s) · {q.nightCount} night(s)</span><strong>{money(q.total)}</strong></div>{q.extraGuestCount>0&&<div className="breakdown-row"><span>3rd-guest charges applied</span><strong>{q.extraGuestCount} extra guest(s)</strong></div>}</div>
            <button className="btn" disabled={!q.available} onClick={()=>chooseRoom(id)}>{q.available?'Select room':'Sold out'}</button></div>
          </article>)}
        </div>
      </section>}
    </main>
  </div>
}
