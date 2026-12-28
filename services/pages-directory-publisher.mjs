// Multi-server directory writer. Use only after the Pages client supports v2.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createPagesServerIdentity, onPagesNameChange} from './pages-server-identity.mjs';
import {mergeServerDirectory} from './pages-server-directory.mjs';
import {validPublishedOrigin} from './pages-address-publisher.mjs';
const ENDPOINT='https://api.github.com/repos/alsmanu1234567-sudo/alsmanu-groups-web/contents/bot-servers.json';
export function createPagesDirectoryPublisher({externalDir,fetcher=globalThis.fetch,log=console.log,refreshMs=1800000,retryMs=30000,now=Date.now}={}) {
 const identity=createPagesServerIdentity({dir:externalDir});
 let desired=null,timer=null,running=false,generation=0,stopped=false;
 function credential(){try{return readFileSync(join(externalDir,'github-token.txt'),'utf8').trim()||String(process.env.PAGES_GITHUB_TOKEN||'').trim()}catch{return String(process.env.PAGES_GITHUB_TOKEN||'').trim()}}
 function schedule(delay){clearTimeout(timer);if(!stopped){timer=setTimeout(run,delay);timer.unref?.()}}
 async function run(){
  if(running||stopped)return; running=true;
  const version=generation,origin=desired,token=credential();let ok=false;
  try {
   if(!token)throw Error('ضع توكن GitHub في bol/github-token.txt');
   const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'alsmanu-pages-publisher'};
   for(let attempt=0;attempt<4;attempt++){
    const get=await fetcher(ENDPOINT,{headers,signal:AbortSignal.timeout(20000)});
    if(get.status!==404&&!get.ok)throw Error(`GitHub HTTP ${get.status}`);
    let prev={},sha;
    if(get.ok){const result=await get.json();sha=result.sha;if(typeof sha!=='string'||typeof result.content!=='string')throw Error('استجابة ملف القائمة غير صالحة');
      prev=JSON.parse(Buffer.from(result.content.replace(/\s/g,''),'base64').toString('utf8'));
    }
    const data=mergeServerDirectory(prev,{id:identity.id,name:identity.name(),origin,now:now(),ttlMs:refreshMs*3});
    const body={message:'Update bot server availability',branch:'main',content:Buffer.from(JSON.stringify(data)+'\n').toString('base64'),...(sha?{sha}:{})};
    const put=await fetcher(ENDPOINT,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    if(put.ok){ok=true;log('[PAGES] تم تحديث حضور السيرفر في القائمة.');break;}
    if(put.status!==409&&put.status!==422)throw Error(`GitHub HTTP ${put.status}`);
   }
   if(!ok)throw Error('تعارض تحديث القائمة؛ ستُعاد المحاولة');
  }catch(error){log('[PAGES] تعذر تحديث القائمة: '+String(error?.message||'خطأ').replaceAll(token||'\0','[محجوب]'))}
  finally{running=false;schedule(version!==generation?0:ok?refreshMs:retryMs)}
 }
 const unsubscribe=onPagesNameChange(()=>{generation++;schedule(0)});
 return {identity,setOrigin(value){const next=value?validPublishedOrigin(value):null;if(value&&!next)throw Error('عنوان النفق غير صالح');desired=next;generation++;schedule(0)},stop(){stopped=true;clearTimeout(timer);unsubscribe()},runNow:run};
}
