'use client';
import { useEffect, useState } from 'react';

export default function RoomCarousel({images,alt}){
  const [index,setIndex]=useState(0);
  const count=images.length;

  useEffect(()=>{
    if(count<2) return;
    const id=setInterval(()=>setIndex(i=>(i+1)%count),4500);
    return ()=>clearInterval(id);
  },[count]);

  function move(delta){setIndex(i=>(i+delta+count)%count)}

  return <div style={{position:'relative',overflow:'hidden',background:'#eef0ed',height:300}}>
    <div style={{display:'flex',height:'100%',transform:`translateX(-${index*100}%)`,transition:'transform .5s cubic-bezier(.2,.7,.2,1)'}}>
      {images.map((src,i)=><img key={src} src={src} alt={`${alt} ${i+1}`} style={{minWidth:'100%',width:'100%',height:'100%',objectFit:'cover'}}/>)}
    </div>
    {count>1&&<>
      <button type="button" aria-label="Previous photo" onClick={()=>move(-1)} style={arrowStyle('left')}>‹</button>
      <button type="button" aria-label="Next photo" onClick={()=>move(1)} style={arrowStyle('right')}>›</button>
      <div style={{position:'absolute',left:0,right:0,bottom:12,display:'flex',justifyContent:'center',gap:7}}>
        {images.map((_,i)=><button key={i} type="button" aria-label={`Photo ${i+1}`} onClick={()=>setIndex(i)} style={{width:i===index?22:8,height:8,borderRadius:99,border:0,padding:0,background:'white',opacity:i===index?1:.55,transition:'.2s'}}/>)}
      </div>
      <div style={{position:'absolute',right:12,top:12,padding:'6px 9px',borderRadius:99,background:'rgba(0,0,0,.48)',color:'white',fontSize:12}}>{index+1} / {count}</div>
    </>}
  </div>
}

function arrowStyle(side){
  return {
    position:'absolute',top:'50%',[side]:12,transform:'translateY(-50%)',
    width:38,height:38,borderRadius:'50%',border:'1px solid rgba(255,255,255,.65)',
    background:'rgba(8,30,27,.62)',color:'white',fontSize:28,lineHeight:1,
    display:'grid',placeItems:'center',paddingBottom:3
  };
}
