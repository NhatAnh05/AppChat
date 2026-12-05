import type { ChatMessage } from '../types/chat.ts';
import type { CreatedRoomMember } from './createRoomProtocol.ts';
import { sameChatUser } from './serverMessage.ts';

/** Observed senders are not a current roster. Never trust local backups or
 * unconfirmed outgoing attempts as evidence of membership. */
export function observedRoomSenders(messages:readonly ChatMessage[],chatId:string,currentUser:string,verified:readonly CreatedRoomMember[]):string[] {
  if(!chatId.startsWith('room:'))return [];
  const names=new Map<string,string>();
  for(const row of messages){
    if(row.chatId!==chatId||row.type!==1||!row.senderId.trim()||!sameChatUser(row.recipientId??'',chatId.slice(5))||/^(local|unverified):/.test(row.id)||row.backupOriginalId||row.sendStatus==='failed'||row.sendStatus==='pending'||sameChatUser(row.senderId,currentUser)||verified.some(m=>sameChatUser(m.name,row.senderId)))continue;
    names.set(row.senderId.trim().toLowerCase(),row.senderId.trim());
  }
  return [...names.values()].sort((a,b)=>a.localeCompare(b,'vi'));
}
