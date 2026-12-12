import type { ChatMessage } from '../types/chat.ts';
import type { UserListItem } from './contactService.ts';
import { isUserMessage } from './messageWorkspace.ts';
import { confirmedRoomMemberNames } from './roomRoster.ts';
import type { CreatedRoomMember } from './createRoomProtocol.ts';
const key=(value:string)=>value.trim().toLowerCase();
const storageKey=(user:string)=>`lyra-saved-contacts-v1:${key(user)}`;
export function readSavedContacts(user:string):string[]{
  try {const rows:unknown=JSON.parse(localStorage.getItem(storageKey(user))??'[]');return Array.isArray(rows)?[...new Map(rows.filter((x):x is string=>typeof x==='string'&&!!key(x)&&key(x)!==key(user)).map(x=>[key(x),x.trim()])).values()]:[];}catch{return [];}
}
export function saveSavedContacts(user:string,names:string[]):void{try{localStorage.setItem(storageKey(user),JSON.stringify(names));}catch{/* storage unavailable */}}
export function isDirectConversationMessage(row:ChatMessage,user:string,peer:string):boolean{
  const me=key(user), other=key(peer), from=key(row.senderId), to=key(row.recipientId??'');
  return !!me&&!!other&&me!==other&&row.type===0&&key(row.chatId)===other&&((from===me&&to===other)||(from===other&&to===me))&&isUserMessage(row)&&!row.backupOriginalId&&!/^(local|unverified):/.test(row.id)&&!['pending','failed','unconfirmed'].includes(row.sendStatus??'')&&!/^__appchat_ctrl[:_]/i.test(row.content.trim());
}
export function hasDirectConversation(rows:readonly ChatMessage[],user:string,peer:string):boolean{return rows.some(row=>isDirectConversationMessage(row,user,peer));}
export function isVerifiedRoomMember(user:string,members:readonly CreatedRoomMember[]|undefined,owner:string|undefined,confirmed:boolean):boolean{
  return !!key(user)&&confirmedRoomMemberNames(members,owner,confirmed).some(name=>key(name)===key(user));
}
/** A candidate is not a contact. Include known names to recheck even if a list is partial. */
export function directoryCandidates(items:readonly UserListItem[],known:readonly UserListItem[],user:string):UserListItem[]{
  const seen=new Map<string,UserListItem>();
  for(const row of [...items,...known]){if(!key(row.name)||(row.type===0&&key(row.name)===key(user)))continue;const id=`${row.type}:${key(row.name)}`;if(!seen.has(id))seen.set(id,row);}
  return [...seen.values()];
}

const roomHintKey=(user:string)=>`lyra-room-candidates-v1:${key(user)}`;
export function readRoomHints(user:string):string[]{try{const rows:unknown=JSON.parse(localStorage.getItem(roomHintKey(user))??'[]');return Array.isArray(rows)?[...new Map(rows.filter((x):x is string=>typeof x==='string'&&!!key(x)).map(x=>[key(x),x.trim()])).values()]:[];}catch{return [];}}
export function rememberRoomHint(user:string,name:string,joined:boolean):void{try{const names=readRoomHints(user).filter(n=>key(n)!==key(name));if(joined)names.push(name);localStorage.setItem(roomHintKey(user),JSON.stringify(names));}catch{/* storage unavailable */}}
