import { getAuthenticatedUsername } from './loginService.ts';
import { confirmRoomAccess, roomAccessDenied, roomAccessVersion } from './roomAccessState.ts';
import { assertCurrentSession } from './sessionScope.ts';
import { confirmedRoomMemberNames } from './roomRoster.ts';
import type { CreatedRoom } from './createRoomProtocol.ts';
import { rememberRoomHint } from './personalDirectory.ts';

/** An explicit success may omit the snapshot on some deployments. Never
 * manufacture roster/history or retry a mutation; read membership separately. */
export class IncompleteRoomSuccess extends Error {}
export class RoomMembershipUnverifiedError extends Error {}
const record=(value:unknown):Record<string,unknown>|undefined=>value && typeof value==='object' && !Array.isArray(value)?value as Record<string,unknown>:undefined;
export function isSparseRoomSuccess(data:unknown, name:string):boolean {
  const outer=record(data);
  if(!outer)return data===undefined||data===null||typeof data==='string';
  const sources=[outer,...[record(outer.data),record(outer.room)].filter((v):v is Record<string,unknown>=>!!v)];
  const names=sources.filter(v=>Object.hasOwn(v,'name')).map(v=>v.name);
  if(names.some(v=>typeof v!=='string'||v.trim().toLowerCase()!==name.toLowerCase()))return false;
  const fields=['user','userList','chatMess','chatData'];
  // Invalid supplied arrays are not sparse acknowledgements.
  if(sources.some(v=>fields.some(k=>Object.hasOwn(v,k)&&!Array.isArray(v[k]))))return false;
  return !sources.some(v=>['user','userList'].some(k=>Object.hasOwn(v,k))) || !sources.some(v=>['chatMess','chatData'].some(k=>Object.hasOwn(v,k)));
}
/** GET_USER_LIST may contain historical conversations. Only a fresh successful
 * named room read with the authenticated user in its roster or owner field confirms a join. */
export async function verifyRoomMembership(name:string,session:AbortSignal,signal?:AbortSignal):Promise<CreatedRoom> {
  assertCurrentSession(session);
  if(signal?.aborted)throw new Error('Đã hủy thao tác nhóm.');
  const user=getAuthenticatedUsername();
  if(!user)throw new Error('Chưa xác thực tài khoản.');
  const {getRoomHistory}=await import('./roomChatService.ts');
  const version=roomAccessVersion(name);
  const result=await getRoomHistory(name,1,{signal,fallbackOnTimeout:false,fallbackOnMalformed:false});
  assertCurrentSession(session);
  if(signal?.aborted || getAuthenticatedUsername()!==user)throw new Error('Phiên đăng nhập đã thay đổi.');
  const members=confirmedRoomMemberNames(result.room.user,result.room.reportedOwner,result.serverConfirmed);
  if(!result.serverConfirmed || !members.some(member=>member.toLowerCase()===user.trim().toLowerCase()) || roomAccessVersion(name)!==version) {
    // An incomplete roster is not an explicit server denial. Do not remove the
    // room or erase its loaded history just because one account is omitted.
    throw new RoomMembershipUnverifiedError('Máy chủ chưa xác nhận bạn là thành viên trong danh sách thành viên nhóm hoặc chủ phòng. Không thể báo tham gia thành công.');
  }
  confirmRoomAccess(result.room.name,session);
  return {name:result.room.name,user:result.room.user??[],chatMess:result.room.chatMess,membershipVerifiedByHistory:true,owner:result.room.owner??result.room.reportedOwner,membersError:result.membersError};
}

/** Used by the actual compose UI. A full mutation ACK is still not permission
 * to send until a fresh roster/owner read verifies the authenticated account. */
const pendingMembership = new Map<string,{session:AbortSignal;promise:Promise<CreatedRoom>}>();
const recentAck = new Map<string,{session:AbortSignal;at:number}>();
export function recordRoomMutationAck(name:string,session:AbortSignal):void{
  assertCurrentSession(session);
  recentAck.set(name.trim().toLowerCase(),{session,at:Date.now()});
  const user=getAuthenticatedUsername();if(user)rememberRoomHint(user,name,true);
}
export function performVerifiedRoomMembership(mode:'group'|'join',name:string,session:AbortSignal,listedName?:string):Promise<CreatedRoom> {
  assertCurrentSession(session);
  const target=listedName??name;
  const key=target.trim().toLowerCase();
  const pending=pendingMembership.get(key);
  if(pending?.session===session)return pending.promise;
  const task=(async()=>{
    if(mode==='join'){
      try{return {...await verifyRoomMembership(target,session),alreadyMember:true};}
      catch(error){
        // If the roster is incomplete, membership is unknown, not a negative authorization.
        // Never repeat a recently acknowledged mutation or one for a known room on that basis.
        const ack=recentAck.get(key);
        if(ack?.session===session&&Date.now()-ack.at<60_000)throw new RoomMembershipUnverifiedError('Yêu cầu tham gia đã được gửi. Hãy làm mới danh sách nhóm; không gửi JOIN_ROOM lần nữa ngay lúc này.');
        if(!roomAccessDenied(target)&&!(error instanceof RoomMembershipUnverifiedError && !listedName))throw error;
      }
    }
    assertCurrentSession(session);
    const ack=mode==='group' ? await (await import('./createRoomService.ts')).createRoom(name)
      : await (await import('./roomChatService.ts')).joinRoom(target);
    recordRoomMutationAck(ack.name,session);
    assertCurrentSession(session);
    if(ack.membershipVerifiedByHistory)return ack;
    // A fresh read still wins over an ACK. Retry reads only, never the mutation.
    return verifyRoomMembership(ack.name,session);
  })();
  pendingMembership.set(key,{session,promise:task});
  void task.finally(()=>{if(pendingMembership.get(key)?.promise===task)pendingMembership.delete(key);}).catch(()=>{});
  return task;
}
