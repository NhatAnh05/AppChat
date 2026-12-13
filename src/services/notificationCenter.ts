import { clientId } from '../utils/clientId.ts';
import {parseInteraction,visibleMessageContent} from './messageInteractions.ts';
import {parseRoomInviteMessage} from './groupInvitation.ts';
import type {ChatMessage} from '../types/chat.ts';
export type Notice={id:string;kind:string;title:string;chatId?:string;at:number;read:boolean};
export type NoticePrefs={desktop:boolean;sound:boolean;dnd:boolean};
const key=(user:string)=>'lyra:notices:'+user.trim().toLowerCase();
export function readNotices(user:string):Notice[]{try{return JSON.parse(localStorage.getItem(key(user))||'[]')}catch{return []}}
export function prefs(user:string):NoticePrefs{try{return {desktop:true,sound:false,dnd:false,...JSON.parse(localStorage.getItem(key(user)+':prefs')||'{}')}}catch{return {desktop:true,sound:false,dnd:false}}}
export function savePrefs(user:string,p:NoticePrefs){localStorage.setItem(key(user)+':prefs',JSON.stringify(p));}
const cache=new Map<string,Notice[]>();
export function notices(user:string){return cache.get(key(user))??readNotices(user)}
function write(user:string,rows:Notice[]){cache.set(key(user),rows);try{localStorage.setItem(key(user),JSON.stringify(rows))}catch{/* memory fallback */}window.dispatchEvent(new Event('lyra:notices'));}
export function markNotice(user:string,id?:string){write(user,notices(user).map(n=>!id||n.id===id?{...n,read:true}:n));}
export function markConversationNoticesRead(user:string,chatId:string){const rows=notices(user);const match=(n:Notice)=>!n.read&&n.chatId?.trim().toLowerCase()===chatId.trim().toLowerCase()&&['message','group','mention','group-invite'].includes(n.kind);if(rows.some(match))write(user,rows.map(n=>match(n)?{...n,read:true}:n));}
export function removeNotice(user:string,id:string){write(user,notices(user).filter(n=>n.id!==id));}
let audio:AudioContext|undefined;
export async function unlockNoticeSound(){try{audio??=new AudioContext();await audio.resume()}catch{/* browser restriction */}}
export function addNotice(user:string,n:Omit<Notice,'read'|'at'>,quiet=false){const rows=notices(user);if(rows.some(x=>x.id===n.id))return;write(user,[{...n,read:false,at:Date.now()},...rows].slice(0,500));const p=prefs(user);if(quiet||p.dnd)return;let enabled=true;try{enabled=JSON.parse(localStorage.getItem('lyra-local-profile-'+user)||'{}').notifications!==false}catch{/* default */}if(!enabled)return;
if(p.sound&&audio?.state==='running'){const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=660;g.gain.value=.045;o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.15)}
if(p.desktop&&typeof document!=='undefined'&&document.hidden&&typeof Notification!=='undefined'&&Notification.permission==='granted'){try{const d=new Notification(n.title,{body:'Mở LyraChat để xem.',tag:n.id,silent:true});d.onclick=()=>{window.focus();d.close()}}catch{/* unsupported */}}}
export function messageNotice(user:string,m:ChatMessage,all:ChatMessage[],group:boolean){const norm=(s:string)=>s.trim().toLowerCase();if(norm(m.senderId)===norm(user))return null;const i=parseInteraction(m.content);let kind=group?'group':'message',title=group?`${m.senderId} gửi tin nhắn nhóm`:`Tin nhắn mới từ ${m.senderId}`;
if(i?.kind==='control')return null;if(i?.kind==='reaction'){if(i.operation==='remove'||!all.some(x=>x.chatId===m.chatId&&x.id===i.targetId&&norm(x.senderId)===norm(user)))return null;kind='reaction';title=`${m.senderId} bày tỏ cảm xúc ${i.emoji}`;}else if(parseRoomInviteMessage(m.content)){kind='group-invite';title=`${m.senderId} mời bạn tham gia nhóm`;}else if(group&&[...visibleMessageContent(m.content).matchAll(/@([\p{L}\p{N}_-]+)/gu)].some(x=>[norm(user),'all'].includes(norm(x[1])))){kind='mention';title=`${m.senderId} nhắc tên bạn trong nhóm`;}
if(!m.content.trim())return null;return {id:`${m.chatId}:${m.id}`,kind,title,chatId:m.chatId};}

/** Membership events remain unread until explicitly opened in notifications. */
export function addMembershipNotice(user:string,title:string,chatId?:string){
  addNotice(user,{id:`membership:${clientId()}`,kind:'group-membership',title,...(chatId?{chatId}:{})});
}
