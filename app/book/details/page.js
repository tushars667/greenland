'use client';
import { useEffect, useMemo, useState } from 'react';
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
  const [breakfastPrice,setBreakfastPrice]=useState(0);
  const [guest,setGuest]=useState({
    guestName:'',guestPhone:'',guestEmail:'',notes:'',
    adults:1,children7to17:0,childrenUnder7:0,
    breakfast:false,termsAccepted:false
  });
  const [screen,setScreen]=useState('details');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [fieldErrors,setFieldErrors]=useState({});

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
    setGuest(g=>({...g,adults:next.guests,children7to17:0,childrenUnder7:0}));
    (async()=>{
      try{
        const qs=new URLSearchParams({checkIn:next.checkIn,checkOut:next.checkOut,rooms:String(next.rooms),guests:String(next.guests)});
        const r=await fetch(`/api/availability?${qs}`,{cache:'no-store'});
        const data=await r.json();
        if(!r.ok) throw new Error(data.error||'Could not refresh availability');
        const q=next.roomType==='deluxe'?data.deluxe:data.superDeluxe;
        if(!q?.available) throw new Error('This room is no longer available for those dates. Please search again.');
        setQuote(q);
        setBreakfastPrice(Number(data.breakfastPrice||0));
      }catch(e){setError(e.message)}finally{setLoading(false)}
    })();
  },[]);

  const breakfastTotal=useMemo(()=>{
    if(!guest.breakfast||!quote) return 0;
    return breakfastPrice*Number(quote.guestCount||0)*Number(quote.nightCount||0);
  },[guest.breakfast,breakfastPrice,quote]);

  const roomSubtotal=Number(quote?.total||0);
  const gstAmount=Math.round((roomSubtotal*0.05 + Number.EPSILON)*100)/100;
  const bookingTotal=Math.round((roomSubtotal+gstAmount+breakfastTotal + Number.EPSILON)*100)/100;
  const advanceDue=Math.round((bookingTotal*0.30 + Number.EPSILON)*100)/100;
  const balanceAtCheckIn=Math.round((bookingTotal-advanceDue + Number.EPSILON)*100)/100;

  function jumpTo(id){
    setTimeout(()=>{
      const el=document.getElementById(id);
      if(el){
        el.scrollIntoView({behavior:'smooth',block:'center'});
        const focusable=el.matches?.('input,select,textarea,button')?el:el.querySelector?.('input,select,textarea,button');
        focusable?.focus?.({preventScroll:true});
      }
    },50);
  }

  function validateDetails(includeTerms=false){
    const errors={};
    if(String(guest.guestName).trim().length<2) errors.guestName='Enter the primary guest name.';
    const digits=String(guest.guestPhone).replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'');
    if(!/^[6-9]\d{9}$/.test(digits)) errors.guestPhone='Enter a valid 10-digit Indian mobile number.';
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(guest.guestEmail).trim())) errors.guestEmail='Enter a valid email address.';
    const adults=Number(guest.adults),child7=Number(guest.children7to17),under7=Number(guest.childrenUnder7);
    if(!Number.isInteger(adults)||adults<1) errors.adults='At least one adult (18+) is required.';
    if([child7,under7].some(n=>!Number.isInteger(n)||n<0)) errors.age='Guest age counts must be valid whole numbers.';
    if(stay && adults+child7+under7!==Number(stay.guests)) errors.age=`Age-group total must equal ${stay.guests} selected guest(s).`;
    if(includeTerms&&!guest.termsAccepted) errors.terms='Please accept the booking terms before payment.';
    setFieldErrors(errors);
    const order=['guestName','guestPhone','guestEmail','adults','age','terms'];
    const first=order.find(k=>errors[k]);
    if(first){
      setError(errors[first]);
      jumpTo(`field-${first}`);
      return false;
    }
    setError('');
    return true;
  }

  function reviewBooking(){
    if(!validateDetails(false)) return;
    setScreen('review');
    window.scrollTo({top:0,behavior:'smooth'});
  }

  async function pay(){
    if(!quote||!stay||!validateDetails(true)) return;
    setLoading(true);setError('');
    try{
      const r=await fetch('/api/bookings/create',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...stay,...guest,termsAccepted:true})
      });
      const data=await r.json();
      if(!r.ok) throw new Error(data.error||'Could not start booking');
      if(Math.round(Number(data.amountRupees)*100)!==Math.round(Number(advanceDue)*100)) throw new Error('Advance amount changed. Please go back and review the updated total.');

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
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({...response,bookingCode:data.bookingCode})
          });
          const vd=await vr.json();
          if(!vr.ok){
            setError(vd.error||'Payment verification failed');
            setLoading(false);
            jumpTo('booking-error');
            return;
          }
          router.push(`/booking/${data.bookingCode}`);
        },
        modal:{ondismiss:()=>setLoading(false)}
      });
      rz.open();
    }catch(e){
      setError(e.message);
      setLoading(false);
      jumpTo('booking-error');
    }
  }

  if(loading&&!quote) return <div className="shell"><div className="page"><div className="card">Refreshing availability…</div></div></div>;

  return <div className="shell">
    <header className="topbar">
      <a className="brand" href="/"><img src="/assets/original-logo-card.webp" alt="Greenland"/><span className="brand-copy"><strong>GREENLAND</strong><small>Hotel & Restaurant · Udaipur</small></span></a>
      <div className="toplinks"><a className="btn ghost hide-mobile" href="/book">Start over</a><a className="btn secondary" href="tel:+917340316302">Call</a></div>
    </header>

    <main className="page">
      <div className="hero-copy">
        <div className="eyebrow">Step 3 of 3 · {screen==='details'?'Guest details':'Review & payment'}</div>
        <h1>{screen==='details'?'Who is staying?':'Review your booking.'}</h1>
        <p className="muted">{screen==='details'?'Add the primary guest and age-group details.':'Check everything once more before opening secure Razorpay checkout.'}</p>
      </div>

      <div id="booking-error">{error&&<div className="error" style={{marginBottom:16}}>{error}</div>}</div>
      {!quote&&error&&<a className="btn" href="/book">Back to booking</a>}

      {quote&&stay&&screen==='details'&&<div className="grid2" style={{alignItems:'start'}}>
        <section className="card">
          <div className="eyebrow">Primary guest</div>

          <div id="field-guestName" className="field" style={{marginTop:14}}>
            <label>Guest name *</label>
            <input className="input" autoComplete="name" value={guest.guestName} onChange={e=>setGuest({...guest,guestName:e.target.value})}/>
            {fieldErrors.guestName&&<div className="error" style={{marginTop:6}}>{fieldErrors.guestName}</div>}
          </div>

          <div id="field-guestPhone" className="field" style={{marginTop:14}}>
            <label>Phone / WhatsApp *</label>
            <input className="input" autoComplete="tel" inputMode="numeric" placeholder="10-digit mobile number" maxLength={14} value={guest.guestPhone} onChange={e=>setGuest({...guest,guestPhone:e.target.value})}/>
            <div className="muted" style={{fontSize:12,marginTop:6}}>+91 is added automatically.</div>
            {fieldErrors.guestPhone&&<div className="error" style={{marginTop:6}}>{fieldErrors.guestPhone}</div>}
          </div>

          <div id="field-guestEmail" className="field" style={{marginTop:14}}>
            <label>Email *</label>
            <input className="input" autoComplete="email" type="email" value={guest.guestEmail} onChange={e=>setGuest({...guest,guestEmail:e.target.value})}/>
            {fieldErrors.guestEmail&&<div className="error" style={{marginTop:6}}>{fieldErrors.guestEmail}</div>}
          </div>

          <div className="field" style={{marginTop:14}}>
            <label>Special request <span className="muted">(optional)</span></label>
            <textarea className="textarea" value={guest.notes} onChange={e=>setGuest({...guest,notes:e.target.value})}/>
          </div>
        </section>

        <section className="card" id="field-age">
          <div className="eyebrow">Guest ages</div>
          <h3 style={{marginTop:8}}>Split {stay.guests} guest(s)</h3>
          <p className="muted">For hotel records, tell us how many guests fall into each age group.</p>

          <div className="grid3">
            <div id="field-adults" className="field">
              <label>Adults 18+</label>
              <input className="input" type="number" min="1" max="30" value={guest.adults} onChange={e=>setGuest({...guest,adults:Number(e.target.value)})}/>
            </div>
            <div className="field">
              <label>Children 7–17</label>
              <input className="input" type="number" min="0" max="30" value={guest.children7to17} onChange={e=>setGuest({...guest,children7to17:Number(e.target.value)})}/>
            </div>
            <div className="field">
              <label>Children under 7</label>
              <input className="input" type="number" min="0" max="30" value={guest.childrenUnder7} onChange={e=>setGuest({...guest,childrenUnder7:Number(e.target.value)})}/>
            </div>
          </div>

          <div className="notice" style={{marginTop:14}}>Current total: <strong>{Number(guest.adults)+Number(guest.children7to17)+Number(guest.childrenUnder7)}</strong> / {stay.guests}</div>
          {(fieldErrors.age||fieldErrors.adults)&&<div className="error" style={{marginTop:8}}>{fieldErrors.age||fieldErrors.adults}</div>}

          <label style={{display:'flex',gap:12,alignItems:'flex-start',marginTop:20,padding:16,border:'1px solid rgba(17,33,31,.13)',borderRadius:14,cursor:'pointer'}}>
            <input type="checkbox" checked={guest.breakfast} onChange={e=>setGuest({...guest,breakfast:e.target.checked})} style={{marginTop:4,width:18,height:18}}/>
            <span>
              <strong>Add breakfast</strong><br/>
              <span className="muted">
                {breakfastPrice>0
                  ? `${money(breakfastPrice)} per guest, per night · ${money(breakfastPrice*stay.guests*quote.nightCount)} total`
                  : 'Breakfast price is currently ₹0. The hotel can update this from Admin.'}
              </span>
            </span>
          </label>
        </section>

        <div style={{gridColumn:'1 / -1',display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
          <a className="btn ghost" href={`/book/rooms?checkIn=${stay.checkIn}&checkOut=${stay.checkOut}&rooms=${stay.rooms}&guests=${stay.guests}`}>Back · Change room</a>
          <button className="btn" onClick={reviewBooking}>Next · Review booking</button>
        </div>
      </div>}

      {quote&&stay&&screen==='review'&&<div className="grid2" style={{alignItems:'start'}}>
        <section className="card">
          <div className="eyebrow">Stay summary</div>
          <h2 style={{marginTop:8}}>{quote.roomName}</h2>
          <div className="breakdown">
            <div className="breakdown-row"><span>Check-in</span><strong>{formatCheckIn(stay.checkIn)}</strong></div>
            <div className="breakdown-row"><span>Check-out</span><strong>{formatCheckOut(stay.checkOut)}</strong></div>
            <div className="breakdown-row"><span>Rooms</span><strong>{quote.roomCount}</strong></div>
            <div className="breakdown-row"><span>Total guests</span><strong>{quote.guestCount}</strong></div>
            <div className="breakdown-row"><span>Guest mix</span><strong style={{textAlign:'right'}}>{guest.adults} adult(s), {guest.children7to17} age 7–17, {guest.childrenUnder7} under 7</strong></div>
            <div className="breakdown-row"><span>Nights</span><strong>{quote.nightCount}</strong></div>
          </div>
          <button className="btn ghost" onClick={()=>{setScreen('details');window.scrollTo({top:0,behavior:'smooth'})}}>Edit guest details</button>
        </section>

        <aside className="card">
          <div className="eyebrow">Price & payment</div>
          <div className="breakdown">
            <div className="breakdown-row"><span>Room charges (before GST)</span><strong>{money(roomSubtotal)}</strong></div>
            <div className="breakdown-row"><span>GST @ 5%</span><strong>{money(gstAmount)}</strong></div>
            {guest.breakfast&&<div className="breakdown-row"><span>Breakfast</span><strong>{money(breakfastTotal)}</strong></div>}
            <div className="breakdown-row"><span>Total booking value</span><strong>{money(bookingTotal)}</strong></div>
            <div className="breakdown-row"><span>Advance payable now (30%)</span><strong>{money(advanceDue)}</strong></div>
            <div className="breakdown-row"><span>Balance at check-in (70%)</span><strong>{money(balanceAtCheckIn)}</strong></div>
          </div>

          <div className="notice">Pay only <strong>30% advance online</strong> to confirm the booking. The remaining <strong>70% is payable at check-in</strong>. Confirmed website bookings are <strong>non-refundable</strong>.</div>

          <div id="field-terms" style={{marginTop:16,padding:16,border:'1px solid rgba(17,33,31,.13)',borderRadius:14}}>
            <strong>Booking terms</strong>
            <ul style={{paddingLeft:20,lineHeight:1.6,color:'#53605c',fontSize:14}}>
              <li>Check-in is 12:00 PM and check-out is 10:00 AM.</li>
              <li>30% of the GST-inclusive booking total is payable online as advance; the remaining 70% is due at check-in.</li>
              <li>The confirmed booking and advance payment are non-refundable.</li>
              <li>A valid government-issued photo ID is required for adult guests at check-in.</li>
              <li>The declared guest count must be accurate and may not exceed 3 guests per room.</li>
              <li>The room category is confirmed; a specific room number is assigned by the hotel.</li>
              <li>Breakfast is included only when selected in this booking.</li>
              <li>Hotel policies and applicable local laws must be followed during the stay.</li>
            </ul>

            <label style={{display:'flex',gap:10,alignItems:'flex-start',cursor:'pointer'}}>
              <input type="checkbox" checked={guest.termsAccepted} onChange={e=>setGuest({...guest,termsAccepted:e.target.checked})} style={{marginTop:4,width:18,height:18}}/>
              <span><strong>I have read and accept the booking terms and non-refundable policy.</strong></span>
            </label>
            {fieldErrors.terms&&<div className="error" style={{marginTop:8}}>{fieldErrors.terms}</div>}
          </div>

          <div className="summary-bar" style={{marginTop:18}}>
            <div><div style={{opacity:.72,fontSize:12}}>Advance payable now</div><strong>{money(advanceDue)}</strong><div style={{opacity:.68,fontSize:11,marginTop:2}}>Balance {money(balanceAtCheckIn)} at check-in</div></div>
            <button className="btn" style={{background:'white',color:'#123f3a'}} onClick={pay} disabled={loading}>{loading?'Please wait…':`Pay 30% · ${money(advanceDue)}`}</button>
          </div>
        </aside>
      </div>}
    </main>
  </div>
}
