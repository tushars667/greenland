'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import RoomCarousel from '../../components/RoomCarousel.js';
import { formatCheckIn, formatCheckOut } from '../../../lib/stay-rules.js';

const money=n=>`₹${Number(n||0).toLocaleString('en-IN')}`;

const roomImages={
  deluxe:['/delux_1.JPG','/delux_2.JPG','/delux_3.JPG','/delux_4.JPG','/delux_5.JPG'],
  super_deluxe:['/super_delux_1.JPG','/super_delux_2.JPG','/super_delux_3.JPG','/super_delux_4.JPG','/super_delux_5.JPG']
};

export default function RoomsPage(){
  const router=useRouter();
  const [stay,setStay]=useState(null);
  const [quotes,setQuotes]=useState(null);
  const [error,setError]=useState('');

  useEffect(()=>{
    const p=new URLSearchParams(window.location.search);
    const next={
      checkIn:p.get('checkIn')||'',
      checkOut:p.get('checkOut')||'',
      rooms:Number(p.get('rooms')||1),
      guests:Number(p.get('guests')||1)
    };
    if(!next.checkIn||!next.checkOut){setError('Stay details are missing. Please start again.');return}
    setStay(next);
    (async()=>{
      try{
        const qs=new URLSearchParams(Object.entries(next).map(([k,v])=>[k,String(v)]));
        const r=await fetch(`/api/availability?${qs}`,{cache:'no-store'});
        const data=await r.json();
        if(!r.ok) throw new Error(data.error||'Could not check availability');
        setQuotes(data);
      }catch(e){setError(e.message)}
    })();
  },[]);

  function selectRoom(roomType){
    const qs=new URLSearchParams({...Object.fromEntries(Object.entries(stay).map(([k,v])=>[k,String(v)])),roomType});
    router.push(`/book/details?${qs.toString()}`);
  }

  return <div className="shell">
    <header className="topbar">
      <a className="brand" href="/"><img src="/assets/original-logo-card.webp" alt="Greenland"/><span className="brand-copy"><strong>GREENLAND</strong><small>Hotel & Restaurant · Udaipur</small></span></a>
      <div className="toplinks"><a className="btn ghost hide-mobile" href="/book">Change stay</a><a className="btn secondary" href="tel:+917340316302">Call</a></div>
    </header>
    <main className="page">
      <div className="hero-copy">
        <div className="eyebrow">Step 2 of 3 · Choose room</div>
        <h1>Select your room.</h1>
        {stay&&<p className="muted">{formatCheckIn(stay.checkIn)} → {formatCheckOut(stay.checkOut)} · {stay.rooms} room(s) · {stay.guests} guest(s)</p>}
      </div>
      {error&&<div className="error">{error}</div>}
      {!quotes&&!error&&<div className="card">Checking live availability…</div>}
      {quotes&&<div className="grid2">
        {[
          ['deluxe',quotes.deluxe,'Simple, spacious comfort.'],
          ['super_deluxe',quotes.superDeluxe,'Extra space with a private bathtub.']
        ].map(([id,q,tagline])=><article className="card room-card" key={id}>
          <RoomCarousel images={roomImages[id]} alt={`${q.roomName} room at Hotel Greenland Udaipur`}/>
          <div className="room-body">
            <div className="room-top">
              <div><div className="eyebrow">{q.roomName}</div><h3 style={{marginTop:8}}>{tagline}</h3><div className="muted">Double bed · Air conditioning · Private washroom · TV · Max 3 guests/room</div></div>
              <div><div className="price-big">{money(Math.round((Number(q.total)*1.05+Number.EPSILON)*100)/100)}</div><div className="muted" style={{fontSize:11,textAlign:'right'}}>including 5% GST</div></div>
            </div>
            <div className="breakdown">
              <div className="breakdown-row"><span>{q.roomCount} room(s) · {q.nightCount} night(s) · base</span><strong>{money(q.total)}</strong></div>
              <div className="breakdown-row"><span>GST @ 5%</span><strong>{money(Math.round((Number(q.total)*0.05+Number.EPSILON)*100)/100)}</strong></div>
              {q.extraGuestCount>0&&<div className="breakdown-row"><span>3rd-guest charges</span><strong>Included</strong></div>}
            </div>
            {!q.available&&<div className="error" style={{marginBottom:12}}>Not available for this selected stay.</div>}
            <button className="btn" disabled={!q.available} onClick={()=>selectRoom(id)}>{q.available?'Select & continue':'Unavailable'}</button>
          </div>
        </article>)}
      </div>}
    </main>
  </div>
}
