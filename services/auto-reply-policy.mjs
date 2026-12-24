// Shared schedule/language policy for the auto-reply web editor and dispatcher.
// Days use JavaScript numbering: Sunday=0 through Saturday=6. Empty = all days.
const TIME=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
export function validReplyTimeZone(value) {
  if (!value) return true; // Preserve the server-local behavior of existing rules.
  try { new Intl.DateTimeFormat('en-US',{timeZone:value}).format(0);return true; } catch { return false; }
}
export function normalizeReplyPolicy(input={},existing={}) {
  const source=(name,fallback)=>Object.hasOwn(input,name)?input[name]:(existing[name]??fallback);
  const scheduleFrom=String(source('scheduleFrom','')||'');
  const scheduleTo=String(source('scheduleTo','')||'');
  if ((scheduleFrom||scheduleTo)&&(!TIME.test(scheduleFrom)||!TIME.test(scheduleTo))) throw Error('أدخل وقت البداية والنهاية بصيغة 24 ساعة');
  const scheduleTimeZone=String(source('scheduleTimeZone','')||'').trim();
  if(scheduleTimeZone.length>100||!validReplyTimeZone(scheduleTimeZone))throw Error('المنطقة الزمنية غير صالحة؛ استخدم اسم منطقة مثل Africa/Khartoum');
  const rawDays=source('scheduleDays',[]);
  if(!Array.isArray(rawDays)||rawDays.some(d=>!Number.isInteger(Number(d))||Number(d)<0||Number(d)>6))throw Error('أيام العمل غير صالحة');
  const scheduleDays=[...new Set(rawDays.map(Number))].sort((a,b)=>a-b);
  const perUserWindowHours=Number(source('perUserWindowHours',8));
  if(!Number.isFinite(perUserWindowHours)||perUserWindowHours<1||perUserWindowHours>168)throw Error('مدة حد الشخص يجب أن تكون من 1 إلى 168 ساعة');
  const deleteAfterSec=Number(source('deleteAfterSec',0));
  if(!Number.isInteger(deleteAfterSec)||deleteAfterSec<0||deleteAfterSec>86400)throw Error('مدة الحذف يجب أن تكون من 0 إلى 86400 ثانية');
  const langFilter=String(source('langFilter','')||'');
  if(!['','arabic','english'].includes(langFilter))throw Error('فلتر اللغة غير صالح');
  return {scheduleFrom:scheduleFrom||null,scheduleTo:scheduleTo||null,scheduleTimeZone:scheduleTimeZone||null,scheduleDays,perUserWindowHours,deleteAfterSec,langFilter:langFilter||null};
}
function localClock(now,timeZone){
  if(!timeZone)return {day:now.getDay(),minutes:now.getHours()*60+now.getMinutes()};
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  return {day:DAYS.indexOf(p.weekday),minutes:Number(p.hour)*60+Number(p.minute)};
}
export function matchesReplySchedule(rule={},now=new Date()) {
  let clock;try{clock=localClock(now,rule.scheduleTimeZone||'')}catch{return false}
  if(clock.day<0||!Number.isFinite(clock.minutes))return false;
  const days=Array.isArray(rule.scheduleDays)?rule.scheduleDays:[];
  let activeDay=clock.day;
  const from=String(rule.scheduleFrom||''),to=String(rule.scheduleTo||'');
  if(from&&to){
    if(!TIME.test(from)||!TIME.test(to))return false;
    const [fh,fm]=from.split(':').map(Number),[th,tm]=to.split(':').map(Number);
    const start=fh*60+fm,end=th*60+tm;
    if(start<=end){if(clock.minutes<start||clock.minutes>end)return false;}
    else {if(clock.minutes<start&&clock.minutes>end)return false;if(clock.minutes<=end)activeDay=(activeDay+6)%7;}
  }
  return !days.length||days.includes(activeDay);
}
export function matchesReplyLanguage(filter,text='') {
  if(!filter)return true;
  const letters=Array.from(String(text)).filter(c=>/\p{L}/u.test(c));
  if(!letters.length)return false;
  // Mixed Arabic/Latin or any other alphabet does not count as "only" either.
  if(filter==='arabic')return letters.every(c=>/\p{Script=Arabic}/u.test(c));
  if(filter==='english')return letters.every(c=>/[A-Za-z]/.test(c));
  return false;
}
