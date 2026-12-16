import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { HOTEL_ROOMS } from './staff-db.js';

const DARK=rgb(0.08,0.16,0.12);
const GREEN=rgb(0.07,0.32,0.24);
const MID=rgb(0.38,0.43,0.40);
const LIGHT=rgb(0.93,0.95,0.93);
const LINE=rgb(0.78,0.82,0.79);

function money(value){
  return `Rs. ${Number(value||0).toLocaleString('en-IN',{
    minimumFractionDigits:2,
    maximumFractionDigits:2
  })}`;
}

function prettyDate(value){
  const [y,m,d]=String(value||'').slice(0,10).split('-').map(Number);
  if(!y||!m||!d) return String(value||'');

  return new Intl.DateTimeFormat('en-IN',{
    day:'numeric',
    month:'short',
    year:'numeric',
    timeZone:'Asia/Kolkata'
  }).format(new Date(Date.UTC(y,m-1,d)));
}

function drawText(page,value,x,y,size,font,color=DARK){
  page.drawText(String(value??''),{x,y,size,font,color});
}

function drawRight(page,value,rightEdge,y,size,font,color=DARK){
  const str=String(value??'');
  drawText(page,str,rightEdge-font.widthOfTextAtSize(str,size),y,size,font,color);
}

function drawLine(page,x1,y1,x2,y2,color=LINE,thickness=.6){
  page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness});
}

function statusText(row){
  if(!row) return 'Available';

  let status=row.status==='NIGHT'?'Night':row.status==='HR'?'HR':row.status==='CO'?'CO':'Available';
  if(row.late_checkin) status+=' + Late In';
  if(row.late_checkout) status+=' + Late Out';
  return status;
}

export async function createStaffDailyReportPdf({date,rooms,events,expenses,notes}){
  const pdf=await PDFDocument.create();
  const page=pdf.addPage([595.28,841.89]);
  const regular=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);

  const roomMap=new Map((rooms||[]).map(row=>[String(row.room_no),row]));
  const stats=new Map(HOTEL_ROOMS.map(room=>[room,{
    room,hr:0,night:0,checkouts:0,lateIn:0,lateOut:0
  }]));

  for(const event of events||[]){
    const room=String(event.room_no||'');
    const item=stats.get(room);
    if(!item) continue;

    if(event.action==='ROOM_HR') item.hr++;
    if(event.action==='ROOM_NIGHT') item.night++;
    if(event.action==='ROOM_CHECKOUT') item.checkouts++;
    if(event.action==='ROOM_LATE_CHECKIN') item.lateIn++;
    if(event.action==='ROOM_LATE_CHECKOUT') item.lateOut++;
  }

  const rows=[...stats.values()];
  const totalHr=rows.reduce((sum,row)=>sum+row.hr,0);
  const totalNight=rows.reduce((sum,row)=>sum+row.night,0);
  const totalCheckins=totalHr+totalNight;
  const totalCheckouts=rows.reduce((sum,row)=>sum+row.checkouts,0);
  const totalLateIn=rows.reduce((sum,row)=>sum+row.lateIn,0);
  const totalLateOut=rows.reduce((sum,row)=>sum+row.lateOut,0);
  const inUse=(rooms||[]).filter(row=>row.status==='HR'||row.status==='NIGHT').length;
  const expenseTotal=(expenses||[]).reduce((sum,row)=>sum+Number(row.amount||0),0);
  const guestCount=(notes||[]).reduce((sum,row)=>sum+Number(row.guest_count||0),0);
  const noteCount=(notes||[]).filter(row=>row.guest_name||row.guest_count||row.room_no).length;

  drawText(page,'HOTEL GREENLAND UDAIPUR',42,800,17,bold,GREEN);
  drawText(page,'Daily Sales / Operations Summary',42,780,12,bold,DARK);
  drawRight(page,prettyDate(date),553,800,11,bold,DARK);
  drawLine(page,42,770,553,770,GREEN,1);

  const summary=[
    ['Total check-ins',totalCheckins],
    ['Hourly check-ins',totalHr],
    ['Night check-ins',totalNight],
    ['Check-outs',totalCheckouts],
    ['Rooms in use',`${inUse} / ${HOTEL_ROOMS.length}`],
    ['Late check-in marks',totalLateIn],
    ['Late checkout marks',totalLateOut],
    ['Guests in notes',guestCount],
    ['Booking notes',noteCount],
    ['Recorded expenses',money(expenseTotal)]
  ];

  summary.forEach((item,index)=>{
    const col=index%5;
    const row=Math.floor(index/5);
    const x=42+col*102;
    const y=742-row*43;

    page.drawRectangle({
      x,y:y-23,width:94,height:34,
      color:LIGHT,borderColor:LINE,borderWidth:.5
    });

    drawText(page,item[0],x+5,y+1,6.6,regular,MID);
    drawText(page,item[1],x+5,y-15,10,bold,DARK);
  });

  const top=645;
  page.drawRectangle({x:42,y:top,width:511,height:19,color:GREEN});

  const cols={
    room:48,checkins:92,hr:144,night:181,co:225,
    lateIn:260,lateOut:307,status:362
  };

  drawText(page,'Room',cols.room,top+6,7.2,bold,rgb(1,1,1));
  drawText(page,'Check-ins',cols.checkins,top+6,7.2,bold,rgb(1,1,1));
  drawText(page,'HR',cols.hr,top+6,7.2,bold,rgb(1,1,1));
  drawText(page,'Night',cols.night,top+6,7.2,bold,rgb(1,1,1));
  drawText(page,'CO',cols.co,top+6,7.2,bold,rgb(1,1,1));
  drawText(page,'Late In',cols.lateIn,top+6,7.2,bold,rgb(1,1,1));
  drawText(page,'Late Out',cols.lateOut,top+6,7.2,bold,rgb(1,1,1));
  drawText(page,'Final status',cols.status,top+6,7.2,bold,rgb(1,1,1));

  let y=top-14;

  rows.forEach((item,index)=>{
    const current=roomMap.get(item.room);

    if(index%2===1){
      page.drawRectangle({
        x:42,y:y-3,width:511,height:14,
        color:rgb(0.975,0.98,0.975)
      });
    }

    drawText(page,item.room,cols.room,y,7.5,bold);
    drawText(page,item.hr+item.night,cols.checkins,y,7.5,regular);
    drawText(page,item.hr,cols.hr,y,7.5,regular);
    drawText(page,item.night,cols.night,y,7.5,regular);
    drawText(page,item.checkouts,cols.co,y,7.5,regular);
    drawText(page,item.lateIn,cols.lateIn,y,7.5,regular);
    drawText(page,item.lateOut,cols.lateOut,y,7.5,regular);
    drawText(page,statusText(current),cols.status,y,7.2,regular);

    drawLine(page,42,y-5,553,y-5,LINE,.35);
    y-=14;
  });

  y-=8;
  drawText(page,'Recorded expenses',42,y,9.5,bold,GREEN);
  drawRight(page,money(expenseTotal),553,y,9.5,bold,DARK);
  y-=16;

  const nonEmptyExpenses=(expenses||[]).filter(row=>row.note||Number(row.amount||0)>0);
  const shown=nonEmptyExpenses.slice(0,6);

  if(!shown.length){
    drawText(page,'No expenses recorded.',42,y,8,regular,MID);
  }else{
    shown.forEach(row=>{
      drawText(page,String(row.note||'Expense').slice(0,64),42,y,7.8,regular);
      drawRight(page,money(row.amount),553,y,7.8,regular);
      y-=12;
    });

    if(nonEmptyExpenses.length>shown.length){
      drawText(page,`+ ${nonEmptyExpenses.length-shown.length} more expense row(s)`,42,y,7.4,regular,MID);
    }
  }

  drawLine(page,42,74,553,74,LINE,.6);
  drawText(page,'Room revenue is not calculated because the staff chart does not record sale amounts.',42,57,7.2,regular,MID);
  drawText(page,'This PDF summarizes room activity, manual booking notes and recorded expenses for the selected date.',42,45,7.2,regular,MID);

  return pdf.save();
}
