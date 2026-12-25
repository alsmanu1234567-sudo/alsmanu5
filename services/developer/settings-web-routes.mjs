// Owner-only facade over the existing backup service. Never return GitHub credentials.
import {resolveUid,ownerUid} from '../../dist/webapp-auth.mjs';
import {validRepo} from './github-backup.mjs';
export function registerSettingsBackupRoutes(app,{backup,verifyRepo}={}) {
  if (!backup) throw new TypeError('backup service required');
  const owner=handler=>async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if (String(resolveUid(req) || '') !== String(ownerUid())) return res.status(403).json({error:'هذا القسم للمالك فقط'});
    try { const out=await handler(req); if(out!==undefined)res.json(out); }
    catch(e) {res.status(400).json({error:String(e?.message||'تعذر تنفيذ العملية').slice(0,350)});}
  };
  const privateRepo=async repo=>{const name=validRepo(repo);if(typeof verifyRepo!=='function' || !await verifyRepo(name))throw Error('اختر مستودعاً خاصاً يمكن الوصول إليه');return name;};
  const root='/api/settings/backup';
  app.get(root+'/overview',owner(()=>backup.overview()));
  app.get(root+'/repos',owner(async req=>(await backup.repos(String(req.query?.refresh||'')==='1')).filter(r=>r.private===true).map(r=>({name:r.full_name,private:true,defaultBranch:r.default_branch}))));
  app.post(root+'/snapshot',owner(req=>backup.snapshot(ownerUid(),{areas:req.body?.areas})));
  app.post(root+'/restore',owner(req=>backup.restore(ownerUid(),{snapshot:req.body?.snapshot,areas:req.body?.areas,mode:'merge',onlyExistingUsers:true})));
  app.get(root+'/github/list',owner(async req=>backup.githubList(ownerUid(),{repo:await privateRepo(req.query?.repo),dir:req.query?.dir,branch:req.query?.branch})));
  app.post(root+'/github/push',owner(async req=>backup.githubPush(ownerUid(),{repo:await privateRepo(req.body?.repo),path:req.body?.path,branch:req.body?.branch,areas:req.body?.areas,overwrite:false})));
  app.post(root+'/github/preview',owner(async req=>{
    const pulled=await backup.githubPull(ownerUid(),{repo:await privateRepo(req.body?.repo),path:req.body?.path,branch:req.body?.branch,restore:false});
    const rows=[],max=1000;let total=0;
    const add=(uid,phone,replies)=>{for(const reply of Array.isArray(replies)?replies:[]){total++;if(rows.length>=max)continue;rows.push({user:String(uid),phone:String(phone||''),trigger:String(reply?.trigger||reply?.keyword||reply?.name||'').slice(0,180),type:String(reply?.type||reply?.replyType||'').slice(0,60),text:String(reply?.text||reply?.response||reply?.reply||'').slice(0,300)});}};
    for(const [uid,row] of Object.entries(pulled.snapshot?.users||{})){add(uid,'',row?.replies);for(const profile of Array.isArray(row?.numberReplyProfiles)?row.numberReplyProfiles:[])add(uid,profile?.phone,profile?.replies);}
    return {ok:true,total,replies:rows,truncated:total>max};
  }));
  app.post(root+'/github/pull',owner(async req=>backup.githubPull(ownerUid(),{repo:await privateRepo(req.body?.repo),path:req.body?.path,branch:req.body?.branch,areas:req.body?.areas,mode:'merge',restore:true})));
  app.post(root+'/github/delete',owner(async req=>backup.githubDelete(ownerUid(),{repo:await privateRepo(req.body?.repo),path:req.body?.path,branch:req.body?.branch,sha:req.body?.sha})));
  app.get(root+'/schedule',owner(()=>backup.schedule()));
  app.post(root+'/schedule',owner(async req=>{if(req.body?.enabled)await privateRepo(req.body?.repo);return backup.saveSchedule(ownerUid(),req.body||{});}));
  app.post(root+'/schedule/run',owner(async()=>{await privateRepo(backup.schedule().repo);return backup.runScheduleNow(ownerUid());}));
}
