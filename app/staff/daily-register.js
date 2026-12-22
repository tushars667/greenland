// A4 portrait, all dimensions in points. Table rules stay dark on paper.
export async function drawDailyRegister(pdf,report,date,{StandardFonts,rgb}){
  const page=pdf.addPage([595.28,841.89]);
  const regular=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(0.04,0.07,0.06);
  const green=rgb(0.06,0.25,0.19);
  const tint=rgb(0.92,0.94,0.93);
  const margin=36;
  const width=page.getWidth()-2*margin;
  const gap=14;
  const half=(width-gap)/2;
  const rule=(x1,y1,x2,y2,thickness=1.15)=>{
    page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},thickness,color:ink});
  };
  const cell=(value,left,right,midY,size,font=bold)=>{
    const text=String(value??'');
    if(!text)return;
    const fit=Math.min(size,(right-left-8)/font.widthOfTextAtSize(text,1));
    const x=(left+right-font.widthOfTextAtSize(text,fit))/2;
    page.drawText(text,{x,y:midY-fit*0.35,size:fit,font,color:ink});
  };

  const day=new Intl.DateTimeFormat('en-IN',{
    day:'numeric',month:'long',year:'numeric',timeZone:'UTC'
  }).format(new Date(date+'T00:00:00Z'));
  page.drawText('HOTEL GREENLAND UDAIPUR',{x:margin,y:796,size:15,font:bold,color:green});
  page.drawText(`Daily Register - ${day}`,{x:margin,y:777,size:10,font:bold,color:ink});

  const entries=report.entries||[];
  // Use two lists on busy days to keep the register and totals on page two.
  const split=entries.length>56;
  const rows=Math.max(30,Math.ceil(entries.length/(split?2:1)));
  const top=759;
  const header=24;
  const bottom=132;
  const rowHeight=(top-header-bottom)/rows;
  const size=Math.min(10,rowHeight*0.6);
  const labels=['Sr. No.','Check-in Sr. No.','Room No.','Payment'];

  function register(left,offset){
    const edges=split?[0,35,117,170,half]:[0,60,208,314,width];
    const xs=edges.map(x=>left+x);
    const right=xs[4];
    page.drawRectangle({x:left,y:top-header,width:right-left,height:header,color:tint});
    labels.forEach((label,i)=>cell(label,xs[i],xs[i+1],top-header/2,split?8.5:10));
    rule(left,top,right,top,1.6);
    rule(left,top-header,right,top-header,1.5);
    for(let i=0;i<rows;i++){
      const y=top-header-(i+1)*rowHeight;
      const entry=entries[offset+i];
      if(entry){
        const mid=y+rowHeight/2;
        cell(offset+i+1,xs[0],xs[1],mid,size,regular);
        cell(entry.serial_no,xs[1],xs[2],mid,size);
        cell(entry.room_no,xs[2],xs[3],mid,size);
        // Leave Payment empty for handwriting.
      }
      rule(left,y,right,y,i===rows-1?1.6:1.15);
    }
    xs.forEach(x=>rule(x,top,x,bottom,1.4));
  }
  register(margin,0);
  if(split)register(margin+half+gap,rows);

  function summary(title,left,labels,values){
    page.drawText(title,{x:left,y:108,size:10,font:bold,color:green});
    const right=left+half;
    const col=half/3;
    page.drawRectangle({x:left,y:75,width:half,height:22,color:tint});
    for(const y of [97,75,44])rule(left,y,right,y,1.4);
    for(let i=0;i<=3;i++)rule(left+i*col,97,left+i*col,44,1.4);
    labels.forEach((label,i)=>{
      const x=left+i*col;
      cell(label,x,x+col,86,9);
      cell(values[i],x,x+col,59.5,13);
    });
  }
  const hourly=Number(report.totals?.hourly||0);
  const night=Number(report.totals?.night||0);
  summary('CHECK-INS',margin,['Hourly','Night','Total Rooms'],[hourly,night,hourly+night]);
  const pending=entries.filter(entry=>entry.action==='ROOM_LATE_CHECKIN').length;
  if(pending){
    page.drawText(`Pending late check-ins: ${pending}`,{x:margin+103,y:108,size:9,font:regular,color:ink});
  }
  summary('BEER',margin+half+gap,['King','Tuborg','Budweiser'],[
    report.beer?.king||0,report.beer?.tuborg||0,report.beer?.budweiser||0
  ]);
}
