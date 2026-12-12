import crypto from 'crypto';

const COOKIE = 'greenland_staff';

export const STAFF_USERS = [
  { key:'rod_singh', name:'Rod Singh', role:'staff', env:'STAFF_PASSWORD_ROD_SINGH' },
  { key:'narendra', name:'Narendra', role:'staff', env:'STAFF_PASSWORD_NARENDRA' },
  { key:'kalu', name:'Kalu', role:'staff', env:'STAFF_PASSWORD_KALU' },
  { key:'raju', name:'Raju', role:'staff', env:'STAFF_PASSWORD_RAJU' },
  { key:'krishan', name:'Krishan', role:'staff', env:'STAFF_PASSWORD_KRISHAN' },
  { key:'yash_vardhan', name:'Yash Vardhan', role:'admin', env:'STAFF_PASSWORD_YASH_VARDHAN' }
];

function secret() {
  return process.env.STAFF_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET || '';
}

function sign(value) {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url');
}

function safeEqual(a,b) {
  const x=Buffer.from(String(a || ''));
  const y=Buffer.from(String(b || ''));
  if(x.length!==y.length) return false;
  return crypto.timingSafeEqual(x,y);
}

export function staffUserByKey(key) {
  return STAFF_USERS.find(u=>u.key===key) || null;
}

export function verifyStaffPassword(userKey,password) {
  const user=staffUserByKey(userKey);
  if(!user) return null;
  const expected=process.env[user.env] || '';
  if(!expected || !password || !safeEqual(expected,password)) return null;
  return user;
}

export function createStaffToken(user) {
  if(!secret()) throw new Error('STAFF_SESSION_SECRET or ADMIN_SESSION_SECRET is not configured');
  if(process.env.NODE_ENV==='production' && secret().length<32) {
    throw new Error('Staff session secret must be at least 32 characters in production');
  }
  const payload={
    userKey:user.key,
    name:user.name,
    role:user.role,
    exp:Date.now() + 24*60*60*1000
  };
  const body=Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readStaffToken(token) {
  try{
    if(!token || !secret()) return null;
    const [body,signature]=token.split('.');
    if(!body||!signature) return null;
    const expected=sign(body);
    if(!safeEqual(signature,expected)) return null;
    const payload=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));
    if(Number(payload.exp)<=Date.now()) return null;
    const user=staffUserByKey(payload.userKey);
    if(!user) return null;
    return {userKey:user.key,name:user.name,role:user.role,exp:Number(payload.exp)};
  }catch{
    return null;
  }
}

export function getStaffSession(request) {
  return readStaffToken(request.cookies.get(COOKIE)?.value);
}

export const staffCookieName=COOKIE;
