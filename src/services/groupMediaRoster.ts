import { getRoomHistory } from './roomChatService.ts';
import { assertCurrentSession } from './sessionScope.ts';
import { confirmedRoomMemberNames } from './roomRoster.ts';
import { roomAccessDenied, roomAccessVersion, canonicalRoomName } from './roomAccessState.ts';
import { getAuthenticatedUsername } from './loginService.ts';
import { normalizeUser } from './hybridMediaProtocol.ts';

/** Only a successful fresh history response with server roster and owner grants access.
 * Coalesce simultaneous reads (e.g. two recipients of the same group file). */
const pending = new Map<string,{session:AbortSignal;promise:Promise<string[]>}>();
export function verifiedMediaRoomMembers(room:string,user:string,session:AbortSignal):Promise<string[]> {
 assertCurrentSession(session);
 if(normalizeUser(getAuthenticatedUsername()??'')!==normalizeUser(user))return Promise.reject(new Error('Phiên đăng nhập không khớp tài khoản gửi tệp.'));
 if(roomAccessDenied(room))return Promise.reject(new Error('Máy chủ đã từ chối quyền thành viên. Hãy tham gia nhóm lại.'));
 const version=roomAccessVersion(room);
 const key=JSON.stringify([normalizeUser(user),normalizeUser(room)]);
 const existing=pending.get(key);
 if(existing?.session===session)return existing.promise;
 const promise=(async()=>{
   const result=await getRoomHistory(canonicalRoomName(room),1,{fallbackOnMalformed:false,fallbackOnTimeout:false});
   assertCurrentSession(session);
   if(!result.serverConfirmed||result.membersError||!result.room.user||normalizeUser(result.room.name)!==normalizeUser(room)||roomAccessDenied(room)||roomAccessVersion(room)!==version)throw new Error('Máy chủ chưa cung cấp danh sách thành viên nhóm hợp lệ.');
   const names=confirmedRoomMemberNames(result.room.user,result.room.reportedOwner,result.serverConfirmed);
   if(!names.some(name=>normalizeUser(name)===normalizeUser(user)))throw new Error('Máy chủ chưa xác minh tài khoản của bạn trong danh sách thành viên hoặc chủ phòng. Không thể chuẩn bị tệp P2P.');
   return names;
 })();
 const entry={session,promise};pending.set(key,entry);
 void promise.finally(()=>{if(pending.get(key)===entry)pending.delete(key);}).catch(()=>{});
 return promise;
}
