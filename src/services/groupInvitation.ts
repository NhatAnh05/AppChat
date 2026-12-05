import { normalizeRoomName } from './createRoomProtocol.ts';
import type { ContactEntry } from '../types/contact.ts';
import { sameGroupName } from './groupManagement.ts';

const PREFIX = 'LYRA-ROOM-';
export function makeRoomInviteCode(name:string):string {
  const bytes = new TextEncoder().encode(normalizeRoomName(name));
  return PREFIX + btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
}
export function decodeRoomInviteCode(code:string):string {
  if (!code.startsWith(PREFIX) || code.length>450 || !/^[A-Za-z0-9_-]+$/.test(code.slice(PREFIX.length))) throw new Error('Mã mời nhóm không hợp lệ.');
  try {
    const name=normalizeRoomName(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(code.slice(PREFIX.length).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));
    if(makeRoomInviteCode(name)!==code) throw new Error();
    return name;
  } catch { throw new Error('Mã mời nhóm không hợp lệ.'); }
}
export function makeRoomInvitePath(name:string):string {
  return '/chat?'+new URLSearchParams({invite:makeRoomInviteCode(name)}).toString();
}
export function makeRoomInviteLink(name:string,origin:string):string {
  const url=new URL(makeRoomInvitePath(name),origin);
  if(!['http:','https:'].includes(url.protocol))throw new Error('Địa chỉ ứng dụng không hợp lệ.');
  return url.href;
}
export function resolveRoomJoinInput(input:string):string {
  const value=input.trim();
  if(value.startsWith(PREFIX))return decodeRoomInviteCode(value);
  if(/^https?:\/\//i.test(value)) {
    const url=new URL(value);
    const codes=url.searchParams.getAll('invite');
    if(url.pathname!=='/chat'||codes.length!==1||url.username||url.password)throw new Error('Liên kết mời nhóm không hợp lệ.');
    return decodeRoomInviteCode(codes[0]);
  }
  return normalizeRoomName(value);
}
export function makeRoomInviteMessage(name:string):string {
  return `Mời bạn tham gia nhóm trên LyraChat\nMã mời: ${makeRoomInviteCode(name)}`;
}
export function parseRoomInviteMessage(content:string):{code:string;name:string}|null {
  const prefix='Mời bạn tham gia nhóm trên LyraChat\nMã mời: ';
  if(!content.startsWith(prefix))return null;
  const code=content.slice(prefix.length);
  try{return {code,name:decodeRoomInviteCode(code)};}catch{return null;}
}
export function eligibleInviteFriends(friends:readonly ContactEntry[],self:string,members:readonly {name:string}[]):ContactEntry[] {
  const seen=new Set<string>();
  return friends.filter(friend=>{
    const key=friend.id.trim().toLowerCase();
    if(!key||seen.has(key)||sameGroupName(friend.id,self)||members.some(m=>sameGroupName(m.name,friend.id)))return false;
    seen.add(key);return true;
  });
}
