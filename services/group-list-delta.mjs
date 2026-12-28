import {createHash} from 'node:crypto';
// Version history stores only hashes, scoped by authenticated owner, source
// number and exact socket. Unknown/stale versions get a complete snapshot.
export function createGroupListDelta({maxScopes=16,history=3}={}){
 const scopes=new Map();
 return function delta({uid,sourceNumberId,socket,rows,knownVersion=''}){
  const key=JSON.stringify([String(uid),String(sourceNumberId)]);
  if(!socket||!Array.isArray(rows)||rows.length>5000)throw Error('قائمة المجموعات غير صالحة');
  let scope=scopes.get(key);if(!scope||scope.socket!==socket)scope={socket,versions:new Map()};
  scopes.delete(key);scopes.set(key,scope);while(scopes.size>maxScopes)scopes.delete(scopes.keys().next().value);
  const current=new Map(),hash=createHash('sha256');for(const row of rows){
   if(!row?.jid||current.has(row.jid))throw Error('قائمة المجموعات غير مكتملة');
   const signature=createHash('sha256').update(JSON.stringify(row)).digest('hex');current.set(row.jid,signature);hash.update(row.jid).update('\0').update(signature).update('\n');
  }
  const version=hash.digest('hex'),previous=scope.versions.get(String(knownVersion||''));
  const result=previous?{mode:'delta',version,changes:rows.filter(row=>previous.get(row.jid)!==current.get(row.jid)),removed:[...previous.keys()].filter(jid=>!current.has(jid))}:{mode:'full',version,groups:rows};
  scope.versions.delete(version);scope.versions.set(version,current);while(scope.versions.size>history)scope.versions.delete(scope.versions.keys().next().value);
  return result;
 };
}
