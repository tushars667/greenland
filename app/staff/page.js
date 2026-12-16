'use client';
import { useEffect, useState } from 'react';

const USERS=[
  ['rod_singh','Rod Singh'],['narendra','Narendra'],['kalu','Kalu'],['raju','Raju'],['krishan','Krishan'],['yash_vardhan','Yash Vardhan']
];

const FLOORS=[
  ['101','102','103','104','105','106','107','108'],
  ['201','202','203','204','205','206','207','208'],
  ['301','302','303','304','305','306','307','308']
];

const DELUXE_ROWS=12;
const SUPER_DELUXE_ROWS=5;
const EXPENSE_ROWS=17;

/*
  Hotel work-day rolls at 07:00 IST.
  IST is UTC+05:30, so the desired "business date" is UTC-01:30.
*/
const hotelDayIST=()=>new Date(Date.now()-90*60*1000).toISOString().slice(0,10);

const emptyMeta=()=>({
  beer_king:0,
  beer_tuborg:0,
  beer_budweiser:0,
  start_room:'',
  continue_room:''
});

export default function StaffPage(){
  const [session,setSession]=useState(null);
  const [checking,setChecking]=useState(true);
  const [date,setDate]=useState(hotelDayIST());
  const [history,setHistory]=useState({min:'',max:'',days:10,futureDays:30,operationalDate:''});
  const [rooms,setRooms]=useState({});
  const [roomVisits,setRoomVisits]=useState({});
  const [notes,setNotes]=useState({
    deluxe:Array(DELUXE_ROWS).fill(null),
    super_deluxe:Array(SUPER_DELUXE_ROWS).fill(null)
  });
  const [expenses,setExpenses]=useState(Array(EXPENSE_ROWS).fill(null));
  const [dailyMeta,setDailyMeta]=useState(emptyMeta());
  const [undo,setUndo]=useState(null);
  const [error,setError]=useState('');
  const [saving,setSaving]=useState('');
  const [modal,setModal]=useState(null);

  async function load(targetDate=date){
    setError('');

    const r=await fetch(`/api/staff/state?date=${encodeURIComponent(targetDate)}`,{cache:'no-store'});

    if(r.status===401){
      setSession(null);
      setChecking(false);
      return;
    }

    const data=await r.json();

    if(!r.ok){
      setError(data.error||'Could not load.');
      setChecking(false);
      return;
    }

    setSession(data.user);
    setHistory(data.history||{min:'',max:'',days:10,futureDays:30,operationalDate:''});

    const roomMap={};
    for(const x of data.rooms||[]) roomMap[x.room_no]=x;
    setRooms(roomMap);
    setRoomVisits(data.visits||{});

    const nextNotes={
      deluxe:Array(DELUXE_ROWS).fill(null),
      super_deluxe:Array(SUPER_DELUXE_ROWS).fill(null)
    };

    for(const x of data.notes||[]){
      if(nextNotes[x.category] && x.slot>=1 && x.slot<=nextNotes[x.category].length){
        nextNotes[x.category][x.slot-1]=x;
      }
    }
    setNotes(nextNotes);

    const nextExpenses=Array(EXPENSE_ROWS).fill(null);
    for(const x of data.expenses||[]){
      if(x.slot>=1&&x.slot<=EXPENSE_ROWS) nextExpenses[x.slot-1]=x;
    }
    setExpenses(nextExpenses);

    setDailyMeta({
      beer_king:Number(data.meta?.beer_king||0),
      beer_tuborg:Number(data.meta?.beer_tuborg||0),
      beer_budweiser:Number(data.meta?.beer_budweiser||0),
      start_room:data.meta?.start_room||'',
      continue_room:data.meta?.continue_room||''
    });

    setUndo(data.undo||null);
    setChecking(false);
  }

  useEffect(()=>{load(date)},[]);

  useEffect(()=>{
    if(!session)return;

    const id=setInterval(async()=>{
      const r=await fetch(`/api/staff/state?date=${encodeURIComponent(date)}`,{cache:'no-store'}).catch(()=>null);
      if(!r||!r.ok)return;

      const data=await r.json();
      setHistory(data.history||{min:'',max:'',days:10,futureDays:30,operationalDate:''});

      const roomMap={};
      for(const x of data.rooms||[]) roomMap[x.room_no]=x;

      setRooms(roomMap);
      setRoomVisits(data.visits||{});
      setUndo(data.undo||null);
    },30000);

    return()=>clearInterval(id);
  },[session,date]);

  async function login(userKey,password){
    setError('');

    const r=await fetch('/api/staff/login',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({userKey,password})
    });

    const data=await r.json();

    if(!r.ok){
      setError(data.error||'Login failed.');
      return false;
    }

    setSession(data.user);
    await load(date);
    return true;
  }

  async function logout(){
    await fetch('/api/staff/logout',{method:'POST'});
    setSession(null);
  }

  function changeDate(value){
    setDate(value);
    load(value);
  }

  function clickRoom(roomNo){
    const current=rooms[roomNo]||null;

    if(current && ['HR','NIGHT'].includes(current.status)){
      setModal({mode:'checkout',roomNo,current});
      return;
    }

    const hasPendingLate=Boolean(current?.late_checkin);
    setModal({
      mode:'start',
      roomNo,
      current,
      serialNo:hasPendingLate ? (current?.late_checkin_serial_no||'') : '',
      stayType:hasPendingLate ? 'NIGHT' : 'HR'
    });
  }

  async function sendRoomAction(payload){
    setSaving('room');
    setError('');

    const r=await fetch('/api/staff/room',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload)
    });

    const data=await r.json();

    if(!r.ok){
      setError(data.error||'Could not update room.');
      setSaving('');
      return false;
    }

    setSaving('');
    return true;
  }

  async function confirmRoom(){
    if(!modal)return;

    const isLate=modal.stayType==='LATE';

    const ok=await sendRoomAction(
      isLate
        ? {
            date,
            roomNo:modal.roomNo,
            action:'late_checkin',
            serialNo:modal.serialNo
          }
        : {
            date,
            roomNo:modal.roomNo,
            action:'start',
            serialNo:modal.serialNo,
            stayType:modal.stayType
          }
    );

    if(!ok)return;

    setModal(null);
    await load(date);
  }

  async function checkoutRoom(){
    if(!modal)return;

    const ok=await sendRoomAction({
      date,
      roomNo:modal.roomNo,
      action:'checkout'
    });

    if(!ok)return;

    setModal(null);
    await load(date);
  }

  async function markLateCheckout(){
    if(!modal)return;

    const ok=await sendRoomAction({
      date,
      roomNo:modal.roomNo,
      action:'late_checkout'
    });

    if(!ok)return;

    setModal(null);
    await load(date);
  }

  async function saveNote(category,index,row){
    setSaving(`note-${category}-${index}`);
    setError('');

    const r=await fetch('/api/staff/note',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        date,
        category,
        slot:index+1,
        guestName:row?.guest_name||'',
        guestCount:row?.guest_count??'',
        roomNo:row?.room_no||''
      })
    });

    const data=await r.json();

    if(!r.ok){
      setError(data.error||'Could not save note.');
    }else if(session?.role==='admin'){
      setUndo({action:'NOTE_SAVE'});
    }

    setSaving('');
  }

  async function saveExpense(index,row){
    setSaving(`expense-${index}`);
    setError('');

    const r=await fetch('/api/staff/expense',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        date,
        slot:index+1,
        note:row?.note||'',
        amount:row?.amount??''
      })
    });

    const data=await r.json();

    if(!r.ok){
      setError(data.error||'Could not save expense.');
    }else if(session?.role==='admin'){
      setUndo({action:'EXPENSE_SAVE'});
    }

    setSaving('');
  }

  async function saveDailyMeta(nextMeta){
    setSaving('daily-meta');
    setError('');

    const r=await fetch('/api/staff/daily-meta',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        date,
        ...nextMeta
      })
    });

    const data=await r.json();

    if(!r.ok){
      setError(data.error||'Could not save daily details.');
    }else if(data.meta){
      setDailyMeta({
        beer_king:Number(data.meta.beer_king||0),
        beer_tuborg:Number(data.meta.beer_tuborg||0),
        beer_budweiser:Number(data.meta.beer_budweiser||0),
        start_room:data.meta.start_room||'',
        continue_room:data.meta.continue_room||''
      });
    }

    setSaving('');
  }

  async function readApiResponse(response){
    const text=await response.text();

    if(!text){
      return {error:`Request failed (${response.status}).`};
    }

    try{
      return JSON.parse(text);
    }catch{
      return {error:text.slice(0,300) || `Request failed (${response.status}).`};
    }
  }

  async function doUndo(){
    if(session?.role!=='admin')return;

    setSaving('undo');
    setError('');

    try{
      const r=await fetch('/api/staff/undo',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({})
      });

      const data=await readApiResponse(r);

      if(!r.ok){
        setError(data.error||'Nothing to undo.');
        return;
      }

      await load(date);
    }catch(error){
      setError(error?.message || 'Undo request failed.');
    }finally{
      setSaving('');
    }
  }

  async function undoRoom(roomNo){
    if(session?.role!=='admin')return;

    setSaving('room-undo');
    setError('');

    try{
      const r=await fetch('/api/staff/undo',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({date,roomNo})
      });

      const data=await readApiResponse(r);

      if(!r.ok){
        setError(data.error||'No room action available to undo.');
        return;
      }

      setModal(null);
      await load(date);
    }catch(error){
      setError(error?.message || 'Room undo request failed.');
    }finally{
      setSaving('');
    }
  }

  async function downloadDailyPdf(){
    if(session?.role!=='admin')return;

    setSaving('pdf');
    setError('');

    try{
      const dataResponse=await fetch(`/api/staff/daily-report-data?date=${encodeURIComponent(date)}`,{
        cache:'no-store'
      });
      const report=await dataResponse.json();

      if(!dataResponse.ok){
        throw new Error(report.error||'Could not prepare report.');
      }

      const html2canvas=(await import('html2canvas')).default;
      const {PDFDocument,StandardFonts,rgb}=await import('pdf-lib');

      const target=document.querySelector('.staff-scroll');
      if(!target) throw new Error('Staff page could not be captured.');

      const canvas=await html2canvas(target,{
        scale:1.25,
        useCORS:true,
        backgroundColor:'#f7f2e6',
        width:target.scrollWidth,
        height:target.scrollHeight,
        windowWidth:target.scrollWidth,
        windowHeight:target.scrollHeight,
        scrollX:0,
        scrollY:0,
        logging:false
      });

      const pdf=await PDFDocument.create();

      // PAGE 1: actual screenshot of the current staff page.
      const shot=await pdf.embedJpg(canvas.toDataURL('image/jpeg',0.76));
      const page1=pdf.addPage([841.89,595.28]);
      const margin=16;
      const maxW=page1.getWidth()-margin*2;
      const maxH=page1.getHeight()-margin*2;
      const scale=Math.min(maxW/shot.width,maxH/shot.height);
      const w=shot.width*scale;
      const h=shot.height*scale;

      page1.drawImage(shot,{
        x:(page1.getWidth()-w)/2,
        y:(page1.getHeight()-h)/2,
        width:w,
        height:h
      });

      // PAGE 2: paper-register style table requested by the hotel.
      const page2=pdf.addPage([595.28,841.89]);
      const regular=await pdf.embedFont(StandardFonts.Helvetica);
      const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
      const dark=rgb(0.08,0.16,0.12);
      const green=rgb(0.06,0.29,0.22);
      const line=rgb(0.70,0.73,0.71);

      const draw=(value,x,y,size=9,font=regular,color=dark)=>{
        page2.drawText(String(value??''),{x,y,size,font,color});
      };

      const prettyDate=value=>{
        const [yy,mm,dd]=String(value).split('-').map(Number);
        return new Intl.DateTimeFormat('en-IN',{
          day:'numeric',
          month:'long',
          year:'numeric'
        }).format(new Date(Date.UTC(yy,mm-1,dd)));
      };

      draw('HOTEL GREENLAND UDAIPUR',44,805,15,bold,green);
      draw(`Daily Register - ${prettyDate(date)}`,44,785,10,bold,dark);

      const entries=Array.isArray(report.entries)?report.entries:[];
      const tableX=44;
      const tableRight=551;
      const col1=44;
      const col2=165;
      const col3=315;
      const top=750;
      const summaryTop=112;
      const available=top-summaryTop-28;
      const rowHeight=Math.max(6.5,Math.min(21,available/Math.max(entries.length,12)));
      const fontSize=Math.max(6.2,Math.min(9,rowHeight*0.48));

      // Header
      page2.drawLine({start:{x:tableX,y:top},end:{x:tableRight,y:top},color:line,thickness:1});
      page2.drawLine({start:{x:tableX,y:top-24},end:{x:tableRight,y:top-24},color:line,thickness:1});
      page2.drawLine({start:{x:col1,y:top},end:{x:col1,y:summaryTop},color:line,thickness:1});
      page2.drawLine({start:{x:col2,y:top},end:{x:col2,y:summaryTop},color:line,thickness:1});
      page2.drawLine({start:{x:col3,y:top},end:{x:col3,y:summaryTop},color:line,thickness:1});
      page2.drawLine({start:{x:tableRight,y:top},end:{x:tableRight,y:summaryTop},color:line,thickness:1});

      draw('Sr. No.',col1+10,top-16,10,bold,dark);
      draw('Room No.',col2+10,top-16,10,bold,dark);
      draw('Payment',col3+10,top-16,10,bold,dark);

      let y=top-24;

      entries.forEach(entry=>{
        const nextY=y-rowHeight;

        page2.drawLine({
          start:{x:tableX,y:nextY},
          end:{x:tableRight,y:nextY},
          color:line,
          thickness:.45
        });

        draw(entry.serial_no||'',col1+10,nextY+Math.max(1.5,rowHeight*.28),fontSize,bold,dark);
        draw(entry.room_no||'',col2+10,nextY+Math.max(1.5,rowHeight*.28),fontSize,bold,dark);
        // Payment deliberately left blank.
        y=nextY;
      });

      // Continue blank register lines to the summary area.
      while(y-rowHeight>summaryTop){
        const nextY=y-rowHeight;
        page2.drawLine({
          start:{x:tableX,y:nextY},
          end:{x:tableRight,y:nextY},
          color:line,
          thickness:.35
        });
        y=nextY;
      }

      page2.drawLine({
        start:{x:tableX,y:summaryTop},
        end:{x:tableRight,y:summaryTop},
        color:line,
        thickness:1
      });

      // Bottom-right summary matching the paper layout.
      const bx=365;
      let by=92;

      draw('Beer',bx,by,9,bold,dark);
      draw(`King: ${report.beer?.king||0}`,bx+45,by,8.5,regular,dark);
      by-=15;
      draw(`Tuborg: ${report.beer?.tuborg||0}`,bx+45,by,8.5,regular,dark);
      by-=15;
      draw(`Budweiser: ${report.beer?.budweiser||0}`,bx+45,by,8.5,regular,dark);
      by-=19;
      draw(`Total Hourly: ${report.totals?.hourly||0}`,bx,by,9,bold,dark);
      by-=15;
      draw(`Night Room: ${report.totals?.night||0}`,bx,by,9,bold,dark);

      const bytes=await pdf.save();
      const blob=new Blob([bytes],{type:'application/pdf'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=url;
      a.download=`greenland-daily-${date}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){
      setError(error?.message||'Could not generate PDF.');
    }finally{
      setSaving('');
    }
  }

  const inUseCount=Object.values(rooms).filter(room=>room?.status==='HR'||room?.status==='NIGHT').length;

  if(checking){
    return <div className="staff-login">
      <div className="staff-login-card">
        <div className="staff-login-ganesh">|| श्री गणेश ||</div>
        <div className="staff-login-title">Loading…</div>
      </div>
    </div>;
  }

  if(!session) return <Login error={error} onLogin={login}/>;

  return <div className="staff-app">
    <div className="staff-scroll">
      <header className="staff-top">
        <div className="staff-top-left">
          {session.role==='admin'&&
            <button
              className="staff-btn light"
              disabled={!undo||saving==='undo'}
              onClick={doUndo}
            >
              ↶ Undo
            </button>
          }
        </div>

        <div className="staff-ganesh">|| श्री गणेश ||</div>

        <div className="staff-top-right">
          <span className="staff-user">{session.name}</span>

          {session.role==='admin'&&<>
            <button
              className="staff-btn light"
              disabled={saving==='pdf'}
              onClick={downloadDailyPdf}
            >
              {saving==='pdf'?'Making PDF…':'Download PDF'}
            </button>
            <a className="staff-btn light" href="/admin">Admin Panel</a>
            <a
              className="staff-btn light"
              href="https://hotel-greenland-hms.vercel.app/"
              target="_blank"
              rel="noreferrer"
            >
              HMS
            </a>
            <a className="staff-btn light" href="/staff/logs">Logs</a>
          </>}

          <button className="staff-btn red" onClick={logout}>Log out</button>
        </div>
      </header>

      <div className="staff-board">
        <aside className="staff-date-rail">
          <div className="staff-date-label">Date</div>
          <input
            className="staff-date"
            type="date"
            value={date}
            min={history.min||undefined}
            max={history.max||undefined}
            onChange={e=>changeDate(e.target.value)}
          />

          <div className="staff-room-count">
            <strong>{inUseCount}</strong> / 24 rooms in use
          </div>

          <div className="staff-history-note">
            {history.days||10} days history · +{history.futureDays||30} advance
          </div>

          <BeerTable
            meta={dailyMeta}
            onChange={next=>setDailyMeta(next)}
            onSave={saveDailyMeta}
          />

          <RoomCarryTable
            meta={dailyMeta}
            onChange={next=>setDailyMeta(next)}
            onSave={saveDailyMeta}
          />
        </aside>

        <main className="staff-main">
          {error&&<div className="staff-error">{error}</div>}

          <h2 className="staff-section-title">Rooms</h2>

          {FLOORS.map((floor,i)=>
            <div className="room-floor" key={i}>
              {floor.map(roomNo=>
                <Room
                  key={roomNo}
                  roomNo={roomNo}
                  state={rooms[roomNo]}
                  visits={roomVisits[roomNo]||[]}
                  onClick={()=>clickRoom(roomNo)}
                />
              )}
            </div>
          )}

          <div className="staff-status">{saving&&saving!=='pdf'?'Saving…':''}</div>
        </main>

        <aside className="staff-expenses">
          <h2 className="staff-section-title">Expenses</h2>

          <div className="staff-panel" style={{padding:0,overflow:'hidden'}}>
            <table className="simple-table">
              <thead><tr><th>Note</th><th className="expense-amount">Amount</th></tr></thead>
              <tbody>
                {expenses.map((row,i)=>
                  <ExpenseRow
                    key={i}
                    row={row}
                    onChange={next=>{
                      const arr=[...expenses];
                      arr[i]=next;
                      setExpenses(arr);
                    }}
                    onBlur={()=>saveExpense(i,expenses[i])}
                  />
                )}
              </tbody>
            </table>
          </div>
        </aside>

        <section className="staff-notes">
          <h2 className="staff-section-title">Notes</h2>

          <div className="notes-grid">
            <NoteTable
              title="Deluxe"
              rows={notes.deluxe}
              onChange={(i,next)=>{
                const arr=[...notes.deluxe];
                arr[i]=next;
                setNotes({...notes,deluxe:arr});
              }}
              onBlur={i=>saveNote('deluxe',i,notes.deluxe[i])}
            />

            <NoteTable
              title="Super Deluxe"
              rows={notes.super_deluxe}
              onChange={(i,next)=>{
                const arr=[...notes.super_deluxe];
                arr[i]=next;
                setNotes({...notes,super_deluxe:arr});
              }}
              onBlur={i=>saveNote('super_deluxe',i,notes.super_deluxe[i])}
            />
          </div>
        </section>
      </div>
    </div>

    {modal&&
      <RoomModal
        modal={modal}
        setModal={setModal}
        saving={saving==='room'||saving==='room-undo'}
        isAdmin={session.role==='admin'}
        onConfirm={confirmRoom}
        onCheckout={checkoutRoom}
        onLateCheckout={markLateCheckout}
        onUndoRoom={()=>undoRoom(modal.roomNo)}
      />
    }
  </div>
}

function Login({error,onLogin}){
  const [userKey,setUserKey]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);

  async function submit(e){
    e.preventDefault();
    setBusy(true);
    const ok=await onLogin(userKey,password);
    if(!ok)setBusy(false);
  }

  return <div className="staff-login">
    <form className="staff-login-card" onSubmit={submit}>
      <div className="staff-login-ganesh">|| श्री गणेश ||</div>
      <div className="staff-login-title">Hotel Greenland Staff</div>

      {error&&<div className="staff-error">{error}</div>}

      <div className="staff-field">
        <label>User</label>
        <select className="staff-input" value={userKey} onChange={e=>setUserKey(e.target.value)} required>
          <option value="">Choose user</option>
          {USERS.map(([k,n])=><option key={k} value={k}>{n}</option>)}
        </select>
      </div>

      <div className="staff-field">
        <label>Password</label>
        <input className="staff-input" type="password" value={password} onChange={e=>setPassword(e.target.value)} required/>
      </div>

      <button className="staff-btn" disabled={busy}>{busy?'Signing in…':'Login'}</button>
    </form>
  </div>
}

function BeerTable({meta,onChange,onSave}){
  const items=[
    ['beer_king','King'],
    ['beer_tuborg','Tuborg'],
    ['beer_budweiser','Budweiser']
  ];

  return <div className="staff-mini-card">
    <div className="staff-mini-title">Beer</div>

    {items.map(([key,label])=>
      <div className="staff-mini-row" key={key}>
        <span>{label}</span>
        <input
          type="number"
          min="0"
          max="999"
          inputMode="numeric"
          value={meta[key]??0}
          onChange={e=>onChange({...meta,[key]:e.target.value})}
          onBlur={()=>onSave(meta)}
        />
      </div>
    )}
  </div>
}

function RoomCarryTable({meta,onChange,onSave}){
  function clean(value){
    return String(value||'').replace(/\D/g,'').slice(0,3);
  }

  return <div className="staff-mini-card carry-card">
    <div className="staff-mini-title">Room Carry</div>

    <div className="staff-mini-row">
      <span>Start room</span>
      <input
        type="text"
        inputMode="numeric"
        maxLength={3}
        value={meta.start_room||''}
        onChange={e=>onChange({...meta,start_room:clean(e.target.value)})}
        onBlur={()=>onSave(meta)}
      />
    </div>

    <div className="staff-mini-row">
      <span>Continue</span>
      <input
        type="text"
        inputMode="numeric"
        maxLength={3}
        value={meta.continue_room||''}
        onChange={e=>onChange({...meta,continue_room:clean(e.target.value)})}
        onBlur={()=>onSave(meta)}
      />
    </div>
  </div>
}

function Room({roomNo,state,visits,onClick}){
  const status=state?.status||'';
  const lateIn=Boolean(state?.late_checkin);
  const lateOut=Boolean(state?.late_checkout);

  const fallback=status==='HR'||status==='NIGHT'
    ? [{kind:status,phase:'active'}]
    : status==='CO'
      ? [{kind:null,phase:'co'}]
      : [];

  const allVisits=Array.isArray(visits)&&visits.length?visits:fallback;
  const visible=allVisits.slice(-3);

  return <div className="room-wrap">
    <button
      className="room-button hms-history-button"
      onClick={onClick}
      aria-label={`Room ${roomNo}${lateIn?' late check-in':''}${lateOut?' late checkout':''}`}
    >
      <span className={`room-ring-scene ${lateIn?'has-late-checkin':''} ${lateOut?'has-late-checkout':''}`} aria-hidden="true">
        {visible.map((visit,i)=>
          <span
            key={`${roomNo}-${i}-${visit.started_at||''}`}
            className={`room-visit-ring room-visit-ring-${i} ring-${visit.phase==='co'?'co':'active'}`}
          >
            {visit.kind&&<span className="room-ring-kind">{visit.kind==='HR'?'hr':'night'}</span>}
            {visit.phase==='co'&&<span className="room-ring-co">CO</span>}
          </span>
        )}

        <strong className="ring-room-number">{roomNo}</strong>

        {lateIn&&<span className="room-late-badge late-in">late in</span>}
        {lateOut&&<span className="room-late-badge late-out">late out</span>}
        {allVisits.length>3&&<span className="ring-overflow">+{allVisits.length-3}</span>}
      </span>
    </button>
  </div>
}

function RoomModal({modal,setModal,saving,isAdmin,onConfirm,onCheckout,onLateCheckout,onUndoRoom}){
  const checkout=modal.mode==='checkout';

  function updateSerial(value){
    setModal({...modal,serialNo:String(value||'').replace(/\D/g,'')});
  }

  return <div
    className="staff-modal-backdrop"
    onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null)}}
  >
    <div className="staff-modal">
      <h2 className="staff-modal-room">Room {modal.roomNo}</h2>

      {checkout ? <>
        <div style={{fontWeight:800,marginBottom:8}}>
          Sr. No. {modal.current?.serial_no||'-'}
        </div>

        <div style={{marginBottom:14}}>
          Current: <strong>{modal.current?.status==='HR'?'HR':'NIGHT'}</strong>
        </div>

        {modal.current?.late_checkin&&
          <div className="late-info">
            Late check-in waiting · Sr. No. {modal.current?.late_checkin_serial_no||'-'}
          </div>
        }

        {modal.current?.late_checkout&&
          <div className="late-info late-out-info">Late Checkout marked</div>
        }

        {modal.current?.status==='NIGHT'&&
          <button
            className="staff-btn late-checkout-btn"
            disabled={saving||modal.current?.late_checkout}
            onClick={onLateCheckout}
          >
            {modal.current?.late_checkout?'Late Checkout ✓':'Late Checkout'}
          </button>
        }

        <div className="modal-actions">
          <button className="staff-btn light" onClick={()=>setModal(null)}>Cancel</button>
          <button className="staff-btn red" disabled={saving} onClick={onCheckout}>
            {saving?'Saving…':'Check Out'}
          </button>
        </div>
      </> : <>
        {modal.current?.late_checkin&&
          <div className="late-info">
            Late check-in already marked · Sr. No. {modal.current?.late_checkin_serial_no||'-'}
          </div>
        }

        <div className="staff-field">
          <label>Sr. No.</label>
          <input
            autoFocus
            className="staff-input"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            value={modal.serialNo}
            onChange={e=>updateSerial(e.target.value)}
            onPaste={e=>{
              e.preventDefault();
              updateSerial(e.clipboardData.getData('text'));
            }}
          />
        </div>

        <div className="stay-type-row three">
          <button
            className={`stay-type ${modal.stayType==='HR'?'selected':''}`}
            onClick={()=>setModal({...modal,stayType:'HR'})}
          >
            HR
          </button>

          <button
            className={`stay-type ${modal.stayType==='NIGHT'?'selected':''}`}
            onClick={()=>setModal({...modal,stayType:'NIGHT'})}
          >
            NIGHT
          </button>

          <button
            className={`stay-type late ${modal.stayType==='LATE'?'selected':''}`}
            onClick={()=>setModal({...modal,stayType:'LATE'})}
          >
            LATE CHECK-IN
          </button>
        </div>

        <div className="modal-actions">
          <button className="staff-btn light" onClick={()=>setModal(null)}>Cancel</button>
          <button className="staff-btn" disabled={saving||!modal.serialNo.trim()} onClick={onConfirm}>
            {saving?'Saving…':modal.stayType==='LATE'?'Mark Late Check-in':'Confirm'}
          </button>
        </div>
      </>}

      {isAdmin&&
        <button
          className="staff-btn light admin-room-undo"
          disabled={saving}
          onClick={onUndoRoom}
        >
          ↶ Undo last action on this room
        </button>
      }
    </div>
  </div>
}

function NoteTable({title,rows,onChange,onBlur}){
  return <div className="staff-panel note-panel notes-fixed-panel">
    <div className="notes-fixed-title">{title}</div>

    <div className="notes-fixed-grid notes-fixed-header" aria-hidden="true">
      <div>Name</div>
      <div>Number</div>
      <div>Room No.</div>
    </div>

    <div className="notes-fixed-body">
      {rows.map((row,i)=>
        <div className="notes-fixed-grid notes-fixed-row" key={i}>
          <div className="notes-fixed-cell">
            <input
              aria-label={`${title} guest name ${i+1}`}
              value={row?.guest_name||''}
              onChange={e=>onChange(i,{...(row||{}),guest_name:e.target.value})}
              onBlur={()=>onBlur(i)}
            />
          </div>

          <div className="notes-fixed-cell">
            <input
              aria-label={`${title} number ${i+1}`}
              type="number"
              inputMode="numeric"
              min="1"
              max="30"
              step="1"
              value={row?.guest_count??''}
              onChange={e=>onChange(i,{...(row||{}),guest_count:e.target.value})}
              onBlur={()=>onBlur(i)}
            />
          </div>

          <div className="notes-fixed-cell">
            <input
              aria-label={`${title} room numbers ${i+1}`}
              type="text"
              inputMode="text"
              maxLength={40}
              placeholder="207, 208"
              value={row?.room_no||''}
              onChange={e=>onChange(i,{...(row||{}),room_no:e.target.value})}
              onBlur={()=>onBlur(i)}
            />
          </div>
        </div>
      )}
    </div>
  </div>
}

function ExpenseRow({row,onChange,onBlur}){
  return <tr>
    <td>
      <input
        value={row?.note||''}
        onChange={e=>onChange({...(row||{}),note:e.target.value})}
        onBlur={onBlur}
      />
    </td>

    <td>
      <input
        type="number"
        min="0"
        step="0.01"
        value={row?.amount??''}
        onChange={e=>onChange({...(row||{}),amount:e.target.value})}
        onBlur={onBlur}
      />
    </td>
  </tr>
}
