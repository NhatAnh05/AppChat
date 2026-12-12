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

/** Display-only roster. Owner metadata and confirmed personal group membership
 * can supplement a partial userList without fabricating a server member ID. */
export type DisplayRoomMember = {id?:number;name:string;source:'roster'|'owner'|'membership';isOwner:boolean;isSelf:boolean};
export function displayRoomRoster(members:readonly CreatedRoomMember[], currentUser:string, knownGroup:boolean, owner?:string):DisplayRoomMember[] {
  const result:DisplayRoomMember[]=[];
  const add=(name:string,source:DisplayRoomMember['source'],id?:number)=>{
    if(!name.trim()||result.some(m=>sameChatUser(m.name,name)))return;
    result.push({id,name:name.trim(),source,isOwner:Boolean(owner&&sameChatUser(name,owner)),isSelf:sameChatUser(name,currentUser)});
  };
  for(const member of members)add(member.name,'roster',member.id);
  if(owner)add(owner,'owner');
  if(knownGroup)add(currentUser,'membership');
  return result.sort((a,b)=>Number(b.isOwner)-Number(a.isOwner)||Number(b.isSelf)-Number(a.isSelf)||a.name.localeCompare(b.name,'vi'));
}

/** The live API reports the room creator separately in `own`. A successful
 * same-room response can confirm the creator even if userList omits them.
 * This does not infer membership from historical senders or directory entries. */
export function confirmedRoomMemberNames(members:readonly CreatedRoomMember[]|undefined, reportedOwner:string|undefined, serverConfirmed:boolean):string[] {
  if(!serverConfirmed)return [];
  const names=new Map<string,string>();
  for(const member of members??[])if(member.name.trim()&&!names.has(member.name.trim().toLowerCase()))names.set(member.name.trim().toLowerCase(),member.name.trim());
  if(reportedOwner?.trim()&&!names.has(reportedOwner.trim().toLowerCase()))names.set(reportedOwner.trim().toLowerCase(),reportedOwner.trim());
  return [...names.values()];
}
