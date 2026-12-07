import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatIndianPhone, publicBookingReference } from './stay-rules.js';

const GREEN = rgb(0.55,0.78,0.12);
const DARK = rgb(0.08,0.08,0.08);
const GREY = rgb(0.38,0.38,0.38);
const LINE = rgb(0.66,0.66,0.66);

function money(value) {
  return `Rs. ${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function dateOnly(value) {
  const raw=String(value||'').slice(0,10);
  const [y,m,d]=raw.split('-');
  return y&&m&&d ? `${d}-${m}-${y}` : raw;
}

function invoiceDate(value) {
  const d=value ? new Date(value) : new Date();
  return new Intl.DateTimeFormat('en-GB',{
    day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Kolkata'
  }).format(d).replaceAll('/','-');
}

function numberToWords(num) {
  const ones=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const tens=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const under100=n=>n<20?ones[n]:`${tens[Math.floor(n/10)]}${n%10?` ${ones[n%10]}`:''}`;
  const under1000=n=>n<100?under100(n):`${ones[Math.floor(n/100)]} Hundred${n%100?` ${under100(n%100)}`:''}`;
  const whole=Math.floor(Number(num)||0);
  const paise=Math.round(((Number(num)||0)-whole)*100);
  let n=whole;
  const parts=[];
  if(n>=10000000){parts.push(`${under1000(Math.floor(n/10000000))} Crore`);n%=10000000;}
  if(n>=100000){parts.push(`${under100(Math.floor(n/100000))} Lakh`);n%=100000;}
  if(n>=1000){parts.push(`${under100(Math.floor(n/1000))} Thousand`);n%=1000;}
  if(n>0) parts.push(under1000(n));
  if(!parts.length) parts.push('Zero');
  return `${parts.join(' ')} Rupees${paise?` and ${under100(paise)} Paise`:''} only`;
}

function drawText(page,text,x,y,size,font,color=DARK,options={}) {
  page.drawText(String(text??''),{x,y,size,font,color,...options});
}

function drawRight(page,text,right,y,size,font,color=DARK) {
  const t=String(text??'');
  const width=font.widthOfTextAtSize(t,size);
  drawText(page,t,right-width,y,size,font,color);
}

function line(page,x1,y1,x2,y2,color=LINE,thickness=.7) {
  page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness});
}

export async function createReceiptPdf(booking) {
  const pdf=await PDFDocument.create();
  const page=pdf.addPage([595.28,841.89]);
  const regular=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);

  const left=42;
  const right=553;

  // Header - matched to the supplied Hotel Greenland tax invoice.
  drawText(page,'Hotel Greenland',left,790,18,bold);
  drawText(page,'Hotel Greenland 1166 Jhamarkotra Road Udaipur',left,772,10.5,regular);
  drawText(page,'Phone no.: 7340316302',left,756,10.5,regular);
  drawText(page,'GSTIN: 08BIGPP3262G2Z5',left,740,10.5,regular);
  drawText(page,'State: 08-Rajasthan',left,724,10.5,regular);
  line(page,left,716,right,716,GREEN,1);

  const title='Tax Invoice';
  const titleW=bold.widthOfTextAtSize(title,18);
  drawText(page,title,(595.28-titleW)/2,692,18,bold,GREEN);

  // Bill To / Invoice Details
  drawText(page,'Bill To',left,660,11,bold);
  drawText(page,String(booking.guest_name||'').toUpperCase(),left,642,11,bold);
  drawText(page,`Contact No.: ${formatIndianPhone(booking.guest_phone)}`,left,624,10.5,regular);

  drawRight(page,'Invoice Details',right,660,11,bold);
  drawRight(page,`Invoice No.: ${publicBookingReference(booking)}`,right,642,10.5,regular);
  drawRight(page,`Date: ${invoiceDate(booking.confirmed_at||booking.created_at)}`,right,624,10.5,regular);

  // Table header
  const top=595;
  page.drawRectangle({x:left,y:top,width:right-left,height:24,color:GREEN});
  const cols={n:left+6,item:left+31,hsn:left+215,qtyLabel:left+285,qtyRight:left+310,unitLabel:left+340,unitRight:left+383,gst:left+393,amountRight:right-4};
  drawText(page,'#',cols.n,top+7,9,bold,rgb(1,1,1));
  drawText(page,'Item Name',cols.item,top+7,9,bold,rgb(1,1,1));
  drawText(page,'HSN/SAC',cols.hsn,top+7,9,bold,rgb(1,1,1));
  drawText(page,'Quantity',cols.qtyLabel,top+7,8.5,bold,rgb(1,1,1));
  drawText(page,'Price/ Unit',cols.unitLabel,top+7,8.5,bold,rgb(1,1,1));
  drawText(page,'GST',cols.gst+10,top+7,8.5,bold,rgb(1,1,1));
  drawRight(page,'Amount',cols.amountRight,top+7,8.5,bold,rgb(1,1,1));

  const roomSubtotal=Number(booking.room_subtotal||0);
  const gstAmount=Number(booking.gst_amount||0);
  const roomGross=roomSubtotal+gstAmount;
  const breakfastTotal=Number(booking.breakfast_total||0);
  const bookingTotal=Number(booking.nightly_total||0);
  const received=Number(booking.amount_paid||0);
  const balance=Math.max(0,Math.round((bookingTotal-received+Number.EPSILON)*100)/100);
  const sgst=Math.round((gstAmount/2+Number.EPSILON)*100)/100;
  const cgst=Math.round((gstAmount-sgst+Number.EPSILON)*100)/100;

  const roomNights=Math.max(1,Number(booking.room_count||1)*Math.max(1,Math.round(
    (new Date(`${String(booking.check_out).slice(0,10)}T00:00:00Z`)-new Date(`${String(booking.check_in).slice(0,10)}T00:00:00Z`))/86400000
  )));
  const roomUnit=roomSubtotal/roomNights;

  let y=567;
  drawText(page,'1',cols.n,y,10,regular);
  drawText(page,`${booking.room_name||booking.room_type} Room`,cols.item,y,10,bold);
  drawRight(page,String(roomNights),cols.qtyRight,y,10,regular);
  drawRight(page,money(roomUnit),cols.unitRight,y,9.5,regular);
  drawText(page,money(gstAmount),cols.gst,y+7,8.5,regular);
  drawText(page,`(${Number(booking.gst_rate||5).toFixed(1)}%)`,cols.gst+7,y-5,8,regular);
  drawRight(page,money(roomGross),cols.amountRight,y,9.5,regular);
  y-=26;

  let itemCount=1;
  if(booking.breakfast_selected && breakfastTotal>0){
    itemCount++;
    const breakfastQty=Math.max(1,Number(booking.guest_count||1)*Math.max(1,Math.round(
      (new Date(`${String(booking.check_out).slice(0,10)}T00:00:00Z`)-new Date(`${String(booking.check_in).slice(0,10)}T00:00:00Z`))/86400000
    )));
    drawText(page,'2',cols.n,y,10,regular);
    drawText(page,'Breakfast',cols.item,y,10,bold);
      drawRight(page,String(breakfastQty),cols.qtyRight,y,10,regular);
    drawRight(page,money(Number(booking.breakfast_unit_price||0)),cols.unitRight,y,9.5,regular);
    drawText(page,'-',cols.gst+14,y,10,regular);
    drawRight(page,money(breakfastTotal),cols.amountRight,y,9.5,regular);
    y-=26;
  }

  line(page,left,y+12,right,y+12,LINE,.7);
  drawText(page,'Total',cols.item,y-4,10,bold);
  drawRight(page,String(roomNights+(booking.breakfast_selected?Number(booking.guest_count||0)*Math.max(1,roomNights/Math.max(1,Number(booking.room_count||1))):0)),cols.qtyRight,y-4,10,bold);
  drawText(page,money(gstAmount),cols.gst,y-4,8.5,bold);
  drawRight(page,money(bookingTotal),cols.amountRight,y-4,9.5,bold);
  line(page,left,y-15,right,y-15,LINE,.7);

  // Lower section
  const lowerTop=y-42;
  drawText(page,'Description',left,lowerTop,10.5,bold);
  drawText(page,`CHECK IN ${dateOnly(booking.check_in)}`,left,lowerTop-20,10,regular);
  drawText(page,'TIME 12:00 PM',left,lowerTop-36,10,regular);
  drawText(page,`CHECK OUT ${dateOnly(booking.check_out)}`,left,lowerTop-52,10,regular);
  drawText(page,'TIME 10:00 AM',left,lowerTop-68,10,regular);

  const sumX=330;
  drawText(page,'Sub Total',sumX,lowerTop,10.5,regular);
  drawRight(page,money(roomSubtotal+breakfastTotal),right,lowerTop,10.5,regular);
  drawText(page,'SGST@2.5%',sumX,lowerTop-22,10.5,regular);
  drawRight(page,money(sgst),right,lowerTop-22,10.5,regular);
  drawText(page,'CGST@2.5%',sumX,lowerTop-44,10.5,regular);
  drawRight(page,money(cgst),right,lowerTop-44,10.5,regular);

  page.drawRectangle({x:sumX-4,y:lowerTop-68,width:right-(sumX-4),height:20,color:GREEN});
  drawText(page,'Total',sumX,lowerTop-63,10.5,bold,rgb(1,1,1));
  drawRight(page,money(bookingTotal),right-4,lowerTop-63,10.5,bold,rgb(1,1,1));

  drawText(page,'Received (30% Advance)',sumX,lowerTop-88,10.5,regular);
  drawRight(page,money(received),right,lowerTop-88,10.5,regular);
  drawText(page,'Balance at Check-in',sumX,lowerTop-110,10.5,regular);
  drawRight(page,money(balance),right,lowerTop-110,10.5,bold);
  line(page,sumX-4,lowerTop-118,right,lowerTop-118,LINE,.7);

  drawText(page,'Invoice Amount In Words',left,lowerTop-92,10.5,bold);
  const words=numberToWords(bookingTotal);
  drawText(page,words,left,lowerTop-112,10,regular);

  drawText(page,'Terms And Conditions',left,lowerTop-145,10.5,bold);
  drawText(page,'30% advance paid online. Remaining 70% payable at check-in.',left,lowerTop-164,9.5,regular);
  drawText(page,'Confirmed website booking and advance are non-refundable.',left,lowerTop-180,9.5,regular);
  drawText(page,'Thank you for doing business with us.',left,lowerTop-196,9.5,regular);

  drawText(page,'For: Hotel Greenland',410,lowerTop-145,10.5,regular);
  drawText(page,'Authorized Signatory',405,lowerTop-218,10.5,bold);

  return pdf.save();
}
