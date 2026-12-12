import { getRoomHistory } from './roomChatService.ts';
import { assertCurrentSession } from './sessionScope.ts';
import { normalizeUser } from './hybridMediaProtocol.ts';

/** Only a successful fresh history response with a real server roster grants access.
 * Coalesce simultaneous reads (e.g. two recipients of the same group file). */
const pending = new Map<string,{session:AbortSignal;promise:Promise<string[]>}>();
export function verifiedMediaRoomMembers(room:string,user:string,session:AbortSignal):Promise<string[]> {
 assertCurrentSession(session);
 const key=JSON.stringify([normalizeUser(user),normalizeUser(room)]);
 const existing=pending.get(key);
 if(existing?.session===session)return existing.promise;
 const promise=(async()=>{
   const result=await getRoomHistory(room,1,{fallbackOnMalformed:false,fallbackOnTimeout:false});
   assertCurrentSession(session);
   if(result.membersError||!result.room.user||normalizeUser(result.room.name)!==normalizeUser(room))throw new Error('Máy chủ chưa cung cấp danh sách thành viên nhóm hợp lệ.');
   const names=result.room.user.map(m=>m.name);
   if(!names.some(name=>normalizeUser(name)===normalizeUser(user)))throw new Error('Bạn không còn trong danh sách thành viên nhóm.');
   return names;
 })();
 const entry={session,promise};pending.set(key,entry);
 void promise.finally(()=>{if(pending.get(key)===entry)pending.delete(key);}).catch(()=>{});
 return promise;
}
