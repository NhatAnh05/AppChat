import { isSoftDisbanded } from './softGroupDisband.ts';
import { getAuthenticatedUsername } from './loginService.ts';
import { readLoginSession } from './sessionStore.ts';
import { currentSessionSignal, isCurrentSession } from './sessionScope.ts';

// A directory entry is not authorization. An explicit denial must win over
// stale directory snapshots until a fresh roster verifies membership again.
export function isRoomAccessDenied(message:string):boolean {
  return /\bnot\s+(?:a\s+)?(?:member|in\s+(?:(?:this|the|a)\s+)?room)|\bnot\s+(?:in|joined)\s+(?:this\s+|the\s+)?(?:group|room)|\broom\s+not\s+found|không\s+phải\s+(?:là\s+)?thành\s+viên|chưa\s+(?:là\s+thành\s+viên|tham\s+gia)|không\s+(?:ở|trong)\s+(?:nhóm|phòng)/i.test(message);
}
const key=(name:string)=>name.trim().toLowerCase();
let scope:AbortSignal|undefined;
const denied=new Set<string>();
const unverified=new Set<string>();
const canonicalNames=new Map<string,string>();
const versions=new Map<string,number>();
const listeners=new Set<(name:string,message:string)=>void>();
function resetIfNeeded(){const session=currentSessionSignal();if(scope!==session){scope=session;denied.clear();unverified.clear();canonicalNames.clear();versions.clear();}}
export function roomAccessDenied(name:string):boolean{resetIfNeeded();return isSoftDisbanded(getAuthenticatedUsername()??readLoginSession()?.username,name)||denied.has(key(name));}
export function roomAccessUnverified(name:string):boolean{resetIfNeeded();return unverified.has(key(name));}
export function markRoomAccessUnverified(name:string,session=currentSessionSignal()):void{if(!isCurrentSession(session))return;resetIfNeeded();unverified.add(key(name));}
export function roomAccessVersion(name:string):number{resetIfNeeded();return versions.get(key(name))??0;}
export function canonicalRoomName(name:string):string{resetIfNeeded();return canonicalNames.get(key(name))??name;}
export function confirmRoomAccess(name:string,session=currentSessionSignal()):void{if(!isCurrentSession(session))return;resetIfNeeded();denied.delete(key(name));unverified.delete(key(name));canonicalNames.set(key(name),name);}

export function rejectRoomAccess(name:string,message:string,session=currentSessionSignal()):void{
  if(!isCurrentSession(session)||!isRoomAccessDenied(message))return;
  resetIfNeeded();denied.add(key(name));versions.set(key(name),roomAccessVersion(name)+1);for(const listener of listeners)listener(name,message);
}
export function onRoomAccessDenied(listener:(name:string,message:string)=>void):()=>void{listeners.add(listener);return()=>{listeners.delete(listener);};}
