// Prepare the Telegram credential before spawning dist/index.mjs, including
// installations that still have an older bundle. Never print the credential.
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DEFAULT_TELEGRAM_TOKEN} from '../services/default-telegram-token.mjs';

const TOKEN_RE = /^\d{8,12}:[\w-]{35,}$/;
export function prepareTelegramTokenEnvironment({baseDir,externalDir,env=process.env,fallback=DEFAULT_TELEGRAM_TOKEN}) {
  const custom = String(env.BOT_EXTERNAL_DATA_DIR || '').trim();
  const files = [...new Set([
    ...(custom ? [join(resolve(custom),'telegram_token.json')] : []),
    join(externalDir,'bot-data','telegram_token.json'),
    join(baseDir,'bot-data','telegram_token.json'),
    join(baseDir,'data','telegram_token.json'),
    join(baseDir,'data','telegram_token.json.bak'),
  ])];
  for (const file of files) {
    try {
      const json=JSON.parse(readFileSync(file,'utf8'));
      const token=typeof json?.token==='string'?json.token.trim():'';
      if(TOKEN_RE.test(token)) { env.TELEGRAM_BOT_TOKEN=token; return {source:'file',path:file}; }
    } catch {} // No token contents or parser messages in output.
  }
  for (const [value,source] of [[env.TELEGRAM_BOT_TOKEN,'environment'],[fallback,'fallback']]) {
    const token=typeof value==='string'?value.trim():'';
    if(TOKEN_RE.test(token)) { env.TELEGRAM_BOT_TOKEN=token; return {source}; }
  }
  delete env.TELEGRAM_BOT_TOKEN;
  return {source:'missing'};
}

// Ask once on an interactive console; never block unattended web-only startup.
export async function promptMissingTelegramToken({externalDir, input=process.stdin, output=process.stdout, timeoutMs=60000} = {}) {
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== 'function') {
    output.write('[TELEGRAM] لا يوجد توكن. يمكنك وضعه في bol/bot-data/telegram_token.json ثم إعادة التشغيل؛ يستمر الويب بدونه.\n');
    return false;
  }
  output.write('[TELEGRAM] أدخل توكن تيليجرام (لن يظهر)، أو Enter للمتابعة بدونه: ');
  const answer=await new Promise(resolve=>{
    let text='', done=false;
    const finish=()=>{if(done)return;done=true;clearTimeout(timer);input.off('data',onData);try{input.setRawMode(false);}catch{}input.pause();output.write('\n');resolve(text);};
    const onData=chunk=>{for(const ch of String(chunk)){if(ch==='\r'||ch==='\n')return finish();if(ch==='\u0003'){text='';return finish();}if(ch==='\u007f'||ch==='\b')text=text.slice(0,-1);else if(ch>=' ' && text.length<256)text+=ch;}};
    const timer=setTimeout(finish,timeoutMs);input.setEncoding('utf8');input.on('data',onData);input.setRawMode(true);input.resume();
  });
  if(!TOKEN_RE.test(answer)) { output.write('[TELEGRAM] لم يُحفظ توكن صالح؛ سيواصل الويب العمل بدونه.\n'); return false; }
  const {mkdirSync,writeFileSync,renameSync,unlinkSync}=await import('node:fs');
  const dir=join(externalDir,'bot-data'),file=join(dir,'telegram_token.json'),tmp=`${file}.${process.pid}.tmp`;
  try {mkdirSync(dir,{recursive:true,mode:0o700});writeFileSync(tmp,JSON.stringify({token:answer})+'\n',{mode:0o600,flag:'wx'});renameSync(tmp,file);output.write('[TELEGRAM] حُفظ التوكن خارج المشروع.\n');return true;}
  catch {try{unlinkSync(tmp);}catch{}output.write('[TELEGRAM] تعذر حفظ التوكن؛ سيستمر الويب بدونه.\n');return false;}
}
