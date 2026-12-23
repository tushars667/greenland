'use client';

import { useEffect, useRef, useState } from 'react';

const endpoint='/api/staff/website';

export default function WebsiteSwitch(){
  const [enabled,setEnabled]=useState(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const pending=useRef(false);

  async function refresh(){
    if(pending.current)return;
    pending.current=true;
    try{
      const r=await fetch(endpoint,{cache:'no-store'});
      const data=await r.json();
      if(!r.ok||typeof data.enabled!=='boolean')throw new Error();
      setEnabled(data.enabled);
      setFailed(false);
    }catch{
      setFailed(true);
    }finally{
      pending.current=false;
    }
  }

  useEffect(()=>{
    refresh();
    window.addEventListener('focus',refresh);
    return ()=>window.removeEventListener('focus',refresh);
  },[]);

  async function toggle(){
    if(pending.current)return;
    if(failed)return refresh();
    const next=!enabled;
    if(!window.confirm(next
      ? 'Turn the website ON and resume online bookings?'
      : 'Turn the website OFF? Guests will see a maintenance page and can call reception. New online bookings will pause.'))return;
    pending.current=true;
    setBusy(true);
    try{
      const r=await fetch(endpoint,{
        method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({enabled:next})
      });
      const data=await r.json();
      if(!r.ok||data.enabled!==next)throw new Error();
      setEnabled(next);
    }catch{
      setFailed(true);
      window.alert('Change could not be confirmed. Click Website to check its status.');
    }finally{
      pending.current=false;
      setBusy(false);
    }
  }

  return <button
    className={'staff-btn '+(failed?'light':enabled===false?'red':'')}
    style={{whiteSpace:'nowrap',padding:'0 12px'}}
    onClick={toggle}
    disabled={busy||(!failed&&enabled===null)}
    title={failed?'Check website status':enabled?'Turn website off':'Turn website on'}
  >Website {failed?'Retry':busy||enabled===null?'…':enabled?'ON':'OFF'}</button>;
}
