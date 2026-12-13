import { clientId } from '../utils/clientId.ts';
import type { ChatMessage } from '../types/chat.ts';
import { parseMediaMessage } from './mediaMessages.ts';
import { MEDIA_PREFIX } from './mediaProtocol.ts';
import { makeReply, parseInteraction, visibleMessageContent } from './messageInteractions.ts';

/** Per user action, not per upload/URL. The token survives WebSocket and history
 * because it is stored inside the existing text envelope, not a new API field. */
export function stampMediaTransmission(content:string):string {
  const reply=parseInteraction(content);
  if(reply?.kind==='reply') {
    const stamped=stampMediaTransmission(reply.text);
    return stamped===reply.text?content:makeReply(stamped,reply.reply);
  }
  const media=parseMediaMessage(content);
  if(!media)return content;
  return MEDIA_PREFIX+JSON.stringify({...media,clientMessageId:clientId()});
}
export function mediaTransmissionId(content:string):string|undefined {
  const text=visibleMessageContent(content);
  if(!text.startsWith(MEDIA_PREFIX)||!parseMediaMessage(text))return undefined;
  try{const id:unknown=JSON.parse(text.slice(MEDIA_PREFIX.length)).clientMessageId;
    return typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)?id:undefined;
  }catch{return undefined;}
}
const norm=(s:string|undefined)=>(s??'').trim().toLowerCase();
export function mediaTransmissionKey(m:ChatMessage):string|undefined {
  const id=mediaTransmissionId(m.content);
  if(!id||m.backupOriginalId||m.id.startsWith('unverified:'))return undefined;
  return JSON.stringify([norm(m.chatId),m.type??0,norm(m.senderId),norm(m.recipientId),id,m.content]);
}
export function sameMediaTransmission(a:ChatMessage,b:ChatMessage):boolean {
  const key=mediaTransmissionKey(a);return !!key&&key===mediaTransmissionKey(b);
}
/** Old Cloudinary uploads have random asset URLs, but no client message token.
 * Only use these for bounded one-to-one provisional/history reconciliation;
 * never merge two distinct authoritative legacy server IDs. */
export function legacyCloudMedia(content:string):boolean {
  if(mediaTransmissionId(content))return false;
  const media=parseMediaMessage(visibleMessageContent(content));
  return !!media?.items.length&&media.items.every(item=>{
    if(!item.url)return false;
    try{const u=new URL(item.url);return u.origin==='https://res.cloudinary.com'&&/\/(image|video|raw)\/upload\/v\d+\//.test(u.pathname);}catch{return false;}
  });
}
