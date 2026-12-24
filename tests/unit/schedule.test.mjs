import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatScheduleTime,
  nextScheduleOccurrence,
  parseScheduleTime,
  processDueSchedules,
  setDeps
} from "../../dist/schedule.mjs";

const KHARTOUM = "Africa/Khartoum";
const FIXED_NOW = Date.parse("2026-11-09T06:00:00.000Z"); // 08:00 in Khartoum

test("relative minute/day inputs are measured from the submitted moment", () => {
  assert.equal(parseScheduleTime("1 دقيقة", { now: FIXED_NOW, timeZone: KHARTOUM }), FIXED_NOW + 60_000);
  assert.equal(parseScheduleTime("١ دقيقة", { now: FIXED_NOW, timeZone: KHARTOUM }), FIXED_NOW + 60_000);
  assert.equal(parseScheduleTime("بعد يوم", { now: FIXED_NOW, timeZone: KHARTOUM }), FIXED_NOW + 86_400_000);
});

test("HH:mm schedules the next local occurrence, including today when still ahead", () => {
  assert.equal(parseScheduleTime("08:22", { now: FIXED_NOW, timeZone: KHARTOUM }), Date.parse("2026-11-09T06:22:00.000Z"));
  assert.equal(parseScheduleTime("07:59", { now: FIXED_NOW, timeZone: KHARTOUM }), Date.parse("2026-11-10T05:59:00.000Z"));
});

test("local display uses the chosen time zone", () => {
  assert.match(formatScheduleTime(FIXED_NOW, KHARTOUM), /08:00/);
});

test("monthly recurrence clamps Jan 31 to the last day of February", () => {
  const previous = Date.parse("2025-01-31T06:22:00.000Z"); // 08:22 in Khartoum
  const next = nextScheduleOccurrence({
    recurringType: "monthly",
    timeZone: KHARTOUM,
    localHour: 8,
    localMinute: 22,
    localDay: 31
  }, previous, previous);
  assert.equal(next, Date.parse("2025-02-28T06:22:00.000Z"));
  assert.equal(nextScheduleOccurrence({
    recurringType: "monthly",
    timeZone: KHARTOUM,
    localHour: 8,
    localMinute: 22,
    localDay: 31
  }, next, next), Date.parse("2025-03-31T06:22:00.000Z"));
});

test("due scheduler resolves the user's telegramId, not the array index", async () => {
  const sent = [];
  const users = new Map([["42", {
    telegramId: "42",
    telegramChatId: null,
    scheduledMessages: [{
      id: "due-1", sourceNumberId:'n', sourceNumber:'249960506662',
      jid: "249960506662@s.whatsapp.net",
      message: "hello",
      sendAt: FIXED_NOW - 1,
      status: "pending"
    }]
  }]]);
  const socket = { user:{id:'249960506662@s.whatsapp.net'},ws:{isOpen:true},
    sendMessage: async (jid, payload) => { sent.push({ jid, payload }); }
  };
  const sessions = new Map([["42_+249960506662", socket]]);
  const saved = [];
  setDeps({
    getUserNumbers: id => [{id:'n',userId:id,number:id==='42'?'+249960506662':'+249123456789'}],
    getAllUsers: () => [...users.values()],
    getUser: (id) => users.get(String(id)),
    saveUser: (id, patch) => {
      saved.push(String(id));
      users.set(String(id), { ...users.get(String(id)), ...patch });
    },
    inMemoryDB: { sessions }
  });

  await processDueSchedules({ sendMessage: async () => {} }, FIXED_NOW);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].jid, "249960506662@s.whatsapp.net");
  assert.deepEqual(saved, ["42", "42"]);
  assert.equal(users.get("42").scheduledMessages[0].status, "sent");
});

test("retrying a partial multi-recipient send skips recipients already delivered", async () => {
  const first = "249960506662@s.whatsapp.net";
  const second = "249123456789@s.whatsapp.net";
  const item = {
    id: "multi-1", sourceNumberId:'n',sourceNumber:'249123456789',sourceNumberId:'n',
    jid: first,
    recipients: [first, second],
    message: "hello",
    sendAt: FIXED_NOW - 1,
    status: "pending"
  };
  const user = { telegramId: "43", scheduledMessages: [item] };
  const users = new Map([[user.telegramId, user]]);
  const attempts = [];
  let failSecond = true;
  const socket = {user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},
    sendMessage: async (jid) => {
      attempts.push(jid);
      if (jid === second && failSecond) {
        failSecond = false;
        throw new Error("temporary failure");
      }
    }
  };
  setDeps({
    getUserNumbers: id => [{id:'n',userId:id,number:id==='42'?'+249960506662':'+249123456789'}],
    getAllUsers: () => [...users.values()],
    getUser: (id) => users.get(String(id)),
    saveUser: (id, patch) => Object.assign(users.get(String(id)), patch),
    inMemoryDB: { sessions: new Map([["43", socket]]) }
  });

  await processDueSchedules({ sendMessage: async () => {} }, FIXED_NOW);
  assert.equal(item.status, "failed");
  assert.deepEqual(item.deliveredRecipients, [first]);

  item.status = "pending";
  item.sendAt = FIXED_NOW;
  await processDueSchedules({ sendMessage: async () => {} }, FIXED_NOW);
  assert.equal(item.status, "sent");
  assert.deepEqual(attempts, [first, second, second]);
});

test('offline sender immediately records reason, original time and next retry, then ends in failure', async () => {
  const job={id:'offline',status:'pending',sourceNumber:'249123456789',sourceNumberId:'n',jid:'249111111111@s.whatsapp.net',message:'hello',sendAt:FIXED_NOW-1};
  const user={telegramId:'1',scheduledMessages:[job]};let writes=0;
  setDeps({getUserNumbers:id=>[{id:'n',userId:id,number:'+249123456789'}],getAllUsers:()=>[user],getUser:()=>user,saveUser:(_id,patch)=>{writes++;Object.assign(user,patch)},inMemoryDB:{sessions:new Map()}});
  await processDueSchedules(null,FIXED_NOW);
  assert.equal(job.status,'pending');assert.match(job.lastError,/غير متصل/);assert.equal(job.lastAttemptAt,FIXED_NOW);assert.equal(job.scheduledFor,FIXED_NOW-1);assert.equal(job.sendAt,FIXED_NOW+300000);assert.equal(job._retries,1);assert.equal(writes,1);
  for(let i=1;i<=12;i++)await processDueSchedules(null,FIXED_NOW+i*300000);
  assert.equal(job.status,'failed');assert.match(job.error,/13 محاولة/);assert.equal(job._retries,13);assert.equal(job.scheduledFor,FIXED_NOW-1);
});

test('send errors record failure and reason without automatically retrying the send',async()=>{
 const item={id:'failed',status:'pending',sourceNumber:'249123456789',sourceNumberId:'n',jid:'249111111111@s.whatsapp.net',message:'hello',sendAt:FIXED_NOW-1};const user={telegramId:'1',scheduledMessages:[item]};let attempts=0;
 const sock={user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{attempts++;throw Error('connection lost')}};
 setDeps({getUserNumbers:id=>[{id:'n',userId:id,number:'+249123456789'}],getAllUsers:()=>[user],getUser:()=>user,saveUser:(_id,p)=>Object.assign(user,p),inMemoryDB:{sessions:new Map([['1',sock]])}});
 await processDueSchedules(null,FIXED_NOW);await processDueSchedules(null,FIXED_NOW+300000);
 assert.equal(attempts,1);assert.equal(item.status,'failed');assert.match(item.error,/connection lost/);assert.equal(item.lastAttemptAt,FIXED_NOW);
});

test('changes made during an awaited send are retained and deleted jobs are not sent',async()=>{
 let release;const gate=new Promise(r=>release=r);const attempts=[];
 const first={id:'first',status:'pending',sourceNumber:'249123456789',sourceNumberId:'n',jid:'249111111111@s.whatsapp.net',message:'one',sendAt:FIXED_NOW-1};
 const second={id:'second',status:'pending',sourceNumber:'249123456789',sourceNumberId:'n',jid:'249222222222@s.whatsapp.net',message:'two',sendAt:FIXED_NOW-1};
 const user={telegramId:'1',scheduledMessages:[first,second]};const sock={user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async(jid)=>{attempts.push(jid);await gate}};
 setDeps({getUserNumbers:id=>[{id:'n',userId:id,number:'+249123456789'}],getAllUsers:()=>[user],getUser:()=>user,saveUser:(_id,p)=>Object.assign(user,p),inMemoryDB:{sessions:new Map([['1',sock]])}});
 const pending=processDueSchedules(null,FIXED_NOW);assert.equal(first.status,'sending');
 const added={id:'new',status:'paused'};user.scheduledMessages=[first,added];release();await pending;
 assert.deepEqual(user.scheduledMessages.map(x=>x.id),['first','new']);assert.equal(first.status,'sent');assert.deepEqual(attempts,[first.jid]);
});

test('a stalled Telegram notification does not block other scheduled sends',async()=>{
 const items=['a','b'].map((id,i)=>({id,status:'pending',sourceNumber:'249123456789',sourceNumberId:'n',jid:`24911111111${i}@s.whatsapp.net`,message:'hello',sendAt:FIXED_NOW-1}));
 const user={telegramId:'1',telegramChatId:'chat',scheduledMessages:items};let count=0;
 const sock={user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{count++}};
 setDeps({getUserNumbers:id=>[{id:'n',userId:id,number:'+249123456789'}],getAllUsers:()=>[user],getUser:()=>user,saveUser:(_id,p)=>Object.assign(user,p),inMemoryDB:{sessions:new Map([['1',sock]])}});
 await processDueSchedules({sendMessage:()=>new Promise(()=>{})},FIXED_NOW);assert.equal(count,2);assert.deepEqual(items.map(x=>x.status),['sent','sent']);
});

test('schedule loop health exposes startup and reports tick errors',async()=>{
 const {getScheduleLoopHealth,startScheduleLoop,stopScheduleLoop}=await import('../../dist/schedule.mjs');
 setDeps({getAllUsers:()=>{throw Error('simulated storage failure')},getUser:()=>null,saveUser:()=>{},inMemoryDB:{sessions:new Map()}});
 // Startup recovery uses getAllUsers; fail there rather than pretending the loop started.
 assert.throws(()=>startScheduleLoop(null),/simulated storage failure/);assert.equal(getScheduleLoopHealth().running,false);
 let calls=0;setDeps({getAllUsers:()=>{if(++calls>1)throw Error('simulated storage failure');return []}});
 const old=console.error;console.error=()=>{};try{startScheduleLoop(null);await new Promise(resolve=>setImmediate(resolve));const health=getScheduleLoopHealth();assert.equal(health.running,true);assert.match(health.lastError,/تعذر فحص/);assert.ok(health.lastTickFinishedAt)}finally{stopScheduleLoop();console.error=old}
});
