import type { ChatMessage } from '../types/chat.ts';
import { makeControl, parseInteraction } from './messageInteractions.ts';
import { sameChatUser } from './serverMessage.ts';
import { clientId } from '../utils/clientId.ts';

// Application-level tombstone. The teacher server still owns the actual room.
export const SOFT_DISBAND_MESSAGE = 'Nhóm đã được giải tán trong LyraChat.';
export class SoftDisbandedError extends Error { constructor(){super(SOFT_DISBAND_MESSAGE);this.name='SoftDisbandedError';} }
const key=(value:string)=>value.trim().toLowerCase();
const storageKey=(user:string,room:string)=>`lyra:disband:v1:${JSON.stringify([key(user),key(room)])}`;
const memory=new Set<string>();
export const isSoftDisbanded=(user:string|null|undefined,room:string):boolean=>{
  if(!user)return false;
  const id=storageKey(user,room);
  if(memory.has(id))return true;
  try {if(readCachedNotice(localStorage.getItem(id),id)){memory.add(id);return true;}}catch{/* storage unavailable */}
  return false;
};
export function assertSoftRoomActive(user:string|null|undefined,room:string):void{
  if(isSoftDisbanded(user,room))throw new SoftDisbandedError();
}
export type SoftDisbandNotice={user:string;room:string;owner:string;requestId:string;member:boolean};
function readCachedNotice(raw:string|null,id:string):SoftDisbandNotice|null {
  try {
    if(!raw)return null;
    const n=JSON.parse(raw) as SoftDisbandNotice;
    if(!n||typeof n.user!=='string'||typeof n.room!=='string'||typeof n.owner!=='string'||typeof n.requestId!=='string'||typeof n.member!=='boolean'||!n.user.trim()||!n.room.trim()||!n.owner.trim()||storageKey(n.user,n.room)!==id||! /^[a-zA-Z0-9_-]{16,100}$/.test(n.requestId))return null;
    return n;
  }catch{return null;}
}
const listeners=new Set<(notice:SoftDisbandNotice)=>void>();
export function onSoftDisband(listener:(notice:SoftDisbandNotice)=>void):()=>void{
  listeners.add(listener);
  // Another tab of the same browser can learn from the same verified cache.
  // This is only a UI lock, not a claim of backend authorization.
  const onStorage=(event:StorageEvent)=>{
    if(!event.key?.startsWith('lyra:disband:v1:'))return;
    const notice=readCachedNotice(event.newValue,event.key);
    if(notice){memory.add(event.key);listener(notice);}
  };
  if(typeof window!=='undefined')window.addEventListener('storage',onStorage);
  return()=>{listeners.delete(listener);if(typeof window!=='undefined')window.removeEventListener('storage',onStorage);};
}
export function makeSoftDisbandContent(room:string,requestId=clientId()):string {
  return makeControl('group-disband',requestId,room);
}
export function parseSoftDisband(content:string):{room:string;requestId:string}|null {
  const packet=parseInteraction(content);
  if(packet?.kind!=='control'||packet.action!=='group-disband'||!packet.text||packet.text.trim()!==packet.text||Array.from(packet.text).length>80||/[\x00-\x1f\x7f]/.test(packet.text)||! /^[a-zA-Z0-9_-]{16,100}$/.test(packet.targetId))return null;
  return {room:packet.text,requestId:packet.targetId};
}
/** Only call on a successful, scoped server history response, NEVER on local/backup/optimistic content. */
export function verifiedSoftDisband(room:string,owner:string|undefined,serverConfirmed:boolean,messages:readonly ChatMessage[]):{owner:string;requestId:string}|null {
  if(!serverConfirmed||!owner?.trim())return null;
  for(const m of messages){
    if(m.type!==1||!sameChatUser(m.chatId,`room:${room}`)||!sameChatUser(m.recipientId??'',room)||!sameChatUser(m.senderId,owner)||!m.id||/^(local|live|ack|unverified):/.test(m.id))continue;
    const marker=parseSoftDisband(m.content);
    if(marker&&sameChatUser(marker.room,room))return {owner,requestId:marker.requestId};
  }
  return null;
}
/** The cache is an account-scoped optimization; it is not server authorization. */
export function rememberSoftDisband(notice:SoftDisbandNotice):void {
  if(isSoftDisbanded(notice.user,notice.room))return;
  const id=storageKey(notice.user,notice.room);memory.add(id);
  try{localStorage.setItem(id,JSON.stringify(notice));}catch{/* use in-memory cache */}
  for(const listener of listeners)listener(notice);
}
