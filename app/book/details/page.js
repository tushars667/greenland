'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatCheckIn, formatCheckOut } from '../../../lib/stay-rules.js';

const money=n=>`₹${Number(n||0).toLocaleString('en-IN')}`;

function loadRazorpay(){
  return new Promise(resolve=>{
    if(window.Razorpay) return resolve(true);
    const s=document.createElement('script');
    s.src='https://checkout.razorpay.com/v1/checkout.js';
    s.onload=()=>resolve(true);
    s.onerror=()=>resolve(false);
    document.body.appendChild(s);
  });
}

export default function BookingDetailsPage(){
  const router=useRouter();
  const [stay,setStay]=useState(null);
  const [quote,setQuote]=useState(null);
  const [guest,setGuest]=useState({guestName:'',guestPhone:'',guestEmail:'',notes:''});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  useEffect(()=>{
    const p=new URLSearchParams(window.location.search);
    const next={
      checkIn:p.get('checkIn')||'',
      checkOut:p.get('checkOut')||'',
      rooms:Number(p.get('rooms')||1),
      guests:Number(p.get('guests')||1),
      roomType:p.get('roomType')||''
    };
    if(!next.checkIn||!next.checkOut||!['deluxe','super_deluxe'].includes(next.roomType)){
      setError('Booking details are incomplete. Please choose your stay again.');
      setLoading(false);
      return;
    }
    setStay(next);
    (async()=>{
      try{
        const qs=new URLSearchParams({checkIn:next.checkIn,checkOut:next.checkOut,rooms:String(next.rooms),guests:String(next.guests)});
        const r=await fetch(`/api/availability?${qs}`,{cache:'no-store'});
        const data=await r.json();
        if(!r.ok) throw new Error(data.error||'Could not refresh availability');
        const q=next.roomType==='deluxe'?data.deluxe:data.superDeluxe;
        if(!q?.available) throw new Error('This room is no longer available for those dates. Please search again.');
        setQuote(q);
      }catch(e){setError(e.message)}finally{setLoading(false)}
    })();
  },[]);

  async function pay(){
    if(!quote||!stay) return;
    setLoading(true);setError('');
    try{
      const r=await fetch('/api/bookings/create',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...stay,...guest})
      });
      const data=await r.json();
      if(!r.ok) throw new Error(data.error||'Could not start booking');
      if(Number(data.amountRupees)!==Number(data.quote.total)) throw new Error('Payment amount mismatch. Please try again.');

      const ok=await loadRazorpay();
      if(!ok) throw new Error('Could not load Razorpay Checkout.');
      const rz=new window.Razorpay({
        key:data.razorpayKeyId,
        amount:data.amountPaise,
        currency:'INR',
        name:'Hotel Greenland Udaipur',
        description:`${data.quote.roomName} · ${data.quote.nightCount} night(s)`,
        order_id:data.orderId,
        prefill:{name:data.guest.name,email:data.guest.email,contact:data.guest.phone},
        theme:{color:'#123f3a'},
        handler:async response=>{
          const vr=await fetch('/api/payments/verify',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({...response,bookingCode:data.bookingCode})
          });
          const vd=await vr.json();
          if(!vr.ok){setError(vd.error||'Payment verification failed');setLoading(false);return;}
          router.push(`/booking/${data.bookingCode}`);
        },
        modal:{ondismiss:()=>setLoading(false)}
      });
      rz.open();
    }catch(e){setError(e.message);setLoading(false)}
  }

  return <div className="shell">
    <header className="topbar">
      <a className="brand" href="/"><img src="/assets/original-logo-card.webp" alt="Greenland"/><span className="brand-copy"><strong>GREENLAND</strong><small>Hotel & Restaurant · Udaipur</small></span></a>
      <div className="toplinks"><a className="btn ghost hide-mobile" href="/book">Change stay</a><a className="btn secondary" href="tel:+917340316302">Call</a></div>
    </header>
    <main className="page">
      <div className="hero-copy"><div className="eyebrow">Step 2 of 2 · Guest details</div><h1>Almost booked.</h1><p className="muted">Enter the primary guest details, review the stay total, and complete the full payment securely through Razorpay.</p></div>
      {loading&&!quote&&<div className="card">Refreshing availability…</div>}
      {error&&<div className="error" style={{marginBottom:16}}>{error}</div>}
      {!loading&&error&&!quote&&<a className="btn" href="/book">Back to availability</a>}

      {quote&&stay&&<div className="grid2" style={{alignItems:'start'}}>
        <section className="card">
          <div className="eyebrow">Guest details</div>
          <h2 style={{marginTop:8}}>Who is staying?</h2>
          <div className="field"><label>Guest name</label><input className="input" autoComplete="name" value={guest.guestName} onChange={e=>setGuest({...guest,guestName:e.target.value})}/></div>
          <div className="field" style={{marginTop:14}}><label>Phone / WhatsApp</label><input className="input" autoComplete="tel" inputMode="numeric" placeholder="10-digit mobile number" maxLength={14} value={guest.guestPhone} onChange={e=>setGuest({...guest,guestPhone:e.target.value})}/><div className="muted" style={{fontSize:12,marginTop:6}}>India +91 is added automatically. You can enter 9530469925 or +91 9530469925.</div></div>
          <div className="field" style={{marginTop:14}}><label>Email <span className="muted">(optional)</span></label><input className="input" autoComplete="email" type="email" value={guest.guestEmail} onChange={e=>setGuest({...guest,guestEmail:e.target.value})}/></div>
          <div className="field" style={{marginTop:14}}><label>Special request <span className="muted">(optional)</span></label><textarea className="textarea" value={guest.notes} onChange={e=>setGuest({...guest,notes:e.target.value})}/></div>
        </section>

        <aside className="card">
          <div className="eyebrow">Booking summary</div>
          <h2 style={{marginTop:8}}>{quote.roomName}</h2>
          <div className="breakdown">
            <div className="breakdown-row"><span>Check-in</span><strong>{formatCheckIn(stay.checkIn)}</strong></div>
            <div className="breakdown-row"><span>Check-out</span><strong>{formatCheckOut(stay.checkOut)}</strong></div>
            <div className="breakdown-row"><span>Rooms</span><strong>{quote.roomCount}</strong></div>
            <div className="breakdown-row"><span>Guests</span><strong>{quote.guestCount}</strong></div>
            <div className="breakdown-row"><span>Nights</span><strong>{quote.nightCount}</strong></div>
            {quote.extraGuestCount>0&&<div className="breakdown-row"><span>3rd guest(s)</span><strong>{quote.extraGuestCount}</strong></div>}
          </div>
          <div className="notice" style={{marginTop:14}}>Full payment only. Your room is held temporarily once you proceed to Razorpay checkout.</div>
          <div className="summary-bar" style={{marginTop:18}}>
            <div><div style={{opacity:.72,fontSize:12}}>Total payable</div><strong>{money(quote.total)}</strong></div>
            <button className="btn" style={{background:'white',color:'#123f3a'}} onClick={pay} disabled={loading}>{loading?'Please wait…':`Pay ${money(quote.total)}`}</button>
          </div>
        </aside>
      </div>}
    </main>
  </div>
}
