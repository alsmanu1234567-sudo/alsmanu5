// Scope persisted native-bot prompt references to the verified WhatsApp number.
// Never fall back to another account or an opaque LID when the phone is unknown.
import {verifiedSocketPhone} from '../whatsapp-number-context.mjs';
import {getBotMessage,recordBotMessage} from './meta-bot-store.mjs';
export function metaBotScope(uid,sock){
 const owner=String(uid||''),phone=verifiedSocketPhone(sock);
 return /^\d{1,20}$/.test(owner)&&phone?`${owner}:${phone}`:null;
}
export function rememberScopedBotPrompt(uid,sock,sent,target){
 const scope=metaBotScope(uid,sock);return scope?recordBotMessage(scope,sent,target):false;
}
export function findScopedBotPrompt(uid,sock,key){
 const scope=metaBotScope(uid,sock);
 if(!scope||key?.fromMe!==true||!/^[a-z0-9._-]+@bot$/i.test(String(key?.remoteJid||'')))return undefined;
 return getBotMessage(scope,key)||undefined;
}
