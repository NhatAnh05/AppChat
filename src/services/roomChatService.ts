import { assertSoftRoomActive, isSoftDisbanded, makeSoftDisbandContent, parseSoftDisband, rememberSoftDisband, SoftDisbandedError, verifiedSoftDisband } from './softGroupDisband.ts';
import { groupDisbandEvent, parseDisbandAck } from './groupDisbandProtocol.ts';
import { clientId } from '../utils/clientId.ts';
import { confirmedRoomMemberNames } from './roomRoster.ts';
import { canonicalRoomName, confirmRoomAccess, rejectRoomAccess, roomAccessDenied, roomAccessUnverified, markRoomAccessUnverified } from './roomAccessState.ts';
import { IncompleteRoomSuccess, isSparseRoomSuccess, verifyRoomMembership, recordRoomMutationAck } from './roomMembershipRecovery.ts';
import { currentSessionSignal, assertCurrentSession } from './sessionScope.ts';
/** Group-related authenticated WebSocket operations. No success is invented on timeout. */
import { getAuthenticatedUsername } from './loginService.ts';
import { websocketService, type WebSocketMessage } from './websocket.ts';
import { normalizeRoomName, parseJoinRoomResponse, parseLeaveRoomResponse,
  parseRoomHistoryResponse, parseRoomSendResponse, makeRoomHistoryRequest,
  makeRoomMessageRequest, type RoomDetails, type RoomHistoryDetails, type RoomHistoryFailure } from './roomChatProtocol.ts';
import type { ChatMessage } from '../types/chat.ts';
import { requestChatHistory } from './chatHistoryTransport.ts';
import { ensureCorrelatedConnection, quarantineResponse, UnconfirmedSendError, enqueueAuthenticatedRequest } from './requestCorrelation.ts';
import { enqueueChatSend } from './chatSendQueue.ts';

type Options={scanDisbandHistory?:boolean;fallbackOnTimeout?:boolean;fallbackOnMalformed?:boolean;timeoutMs?:number;signal?:AbortSignal;knownMessageIds?:readonly string[]};
const groupAcknowledged = new WeakMap<WebSocket, Set<string>>();
const TIMEOUT=10000;
const GROUP_ACK_TIMEOUT=4000;
export class RoomHistoryReadError extends Error {
  readonly members: RoomHistoryFailure['members'];
  constructor(failure:RoomHistoryFailure) { super(failure.message); this.members=failure.members; }
}
function sameRoomName(left:string,right:string):boolean {
  return left.trim().toLocaleLowerCase('vi')===right.trim().toLocaleLowerCase('vi');
}
const roomHistoryRequests = new Map<string,Set<AbortController>>();
function cancelRoomHistory(name:string):void {
  for(const controller of roomHistoryRequests.get(name.trim().toLowerCase())??[]) controller.abort();
}
// Responses do not carry client request IDs. Serialize requests sharing an event.
async function request<T>(event:string,payload:object,interpret:(frame:WebSocketMessage)=>T|null,options:Options={}):Promise<T>{
  if(options.signal?.aborted)throw new Error('Đã hủy thao tác.');
  const session=currentSessionSignal();
  const channel = event === 'SEND_CHAT' ? 'send' : 'room-membership';
  await ensureCorrelatedConnection(session,channel);
  assertCurrentSession(session);
  if(options.signal?.aborted)throw new Error('Đã hủy thao tác.');
  const socket=websocketService.getSocket();
  if(!socket||!websocketService.isAuthenticated())throw new Error('Cần đăng nhập trước khi thao tác nhóm.');
  return new Promise<T>((resolve,reject)=>{
    let ended=false;
    let offMsg=()=>{};let offStatus=()=>{};
    const cleanup=()=>{clearTimeout(timer);offMsg();offStatus();options.signal?.removeEventListener('abort',abort);session.removeEventListener('abort',abort)};
    const fail=(e:Error)=>{if(ended)return;ended=true;cleanup();reject(e)};
    const succeed=(value:T)=>{if(ended)return;ended=true;cleanup();resolve(value)};
    let sent=false;
    const abort=()=>{if(sent)quarantineResponse(socket,channel);fail(new Error('Đã hủy thao tác.'));};
    const timer=setTimeout(()=>{quarantineResponse(socket,channel);if(event==='SEND_CHAT')websocketService.diagnostic('SEND_CHAT','ack-timeout');fail(event==='SEND_CHAT' ? new UnconfirmedSendError('Máy chủ chưa xác nhận tin nhóm. Kiểm tra lịch sử trước khi gửi lại.') : new Error(`Máy chủ chưa xác nhận ${event}.`));},options.timeoutMs??(event==='SEND_CHAT'?GROUP_ACK_TIMEOUT:TIMEOUT));
    offMsg=websocketService.on(event,frame=>{
      if(websocketService.getSocket()!==socket||!websocketService.isAuthenticated()){
        fail(new Error('Phiên đăng nhập đã thay đổi.'));return;
      }
      try{const result=interpret(frame);if(result!==null)succeed(result)}catch(e){fail(e instanceof Error?e:new Error('Phản hồi không hợp lệ.'))}
    });
    offStatus=websocketService.onStatus(s=>{if(s==='DISCONNECTED'||s==='ERROR'){if(sent)quarantineResponse(socket,channel);fail(event==='SEND_CHAT' && sent ? new UnconfirmedSendError('Mất kết nối khi gửi tin nhóm. Kiểm tra lịch sử trước khi gửi lại.') : new Error('Mất kết nối WebSocket.'));}});
    session.addEventListener('abort',abort,{once:true});
    options.signal?.addEventListener('abort',abort,{once:true});
    if(options.signal?.aborted||session.aborted){abort();return}
    try{
      // A queued send/join can race with a newly verified disband during reconnect.
      const target=payload as {name?:string;to?:string};
      if(event==='SEND_CHAT'||event==='JOIN_ROOM')assertSoftRoomActive(getAuthenticatedUsername(),(event==='SEND_CHAT'?target.to:target.name)??'');
      sent=true;websocketService.send(event,payload)
    }catch(e){fail(e instanceof Error?e:new Error('Không gửi được yêu cầu.'))}
  });
}
export async function joinRoom(rawName:string,options:Options={}):Promise<RoomDetails>{
  const name=normalizeRoomName(rawName);
  assertSoftRoomActive(getAuthenticatedUsername(),name);
  const session=currentSessionSignal();
  return enqueueAuthenticatedRequest(()=>{assertSoftRoomActive(getAuthenticatedUsername(),name);return request('JOIN_ROOM',{name},frame=>{
    const result=parseJoinRoomResponse(frame);if(!result)return null;
    if(result.status==='error'){
      if(frame.status==='success'&&isSparseRoomSuccess(frame.data,name)){
        recordRoomMutationAck(name,session);quarantineResponse(websocketService.getSocket(),'room-membership');
        throw new IncompleteRoomSuccess(result.message);
      }
      if(frame.status==='error'&&/already (?:in|joined|a member)|already.*member|đã (?:tham gia|là thành viên)/i.test(result.message))throw new IncompleteRoomSuccess(result.message);
      throw new Error(result.message);
    }
    if(!sameRoomName(result.room.name,name))return null;
    recordRoomMutationAck(result.room.name,session);return result.room;
  },options);}).catch(error=>{
    if(error instanceof IncompleteRoomSuccess)return verifyRoomMembership(name,session,options.signal);
    throw error;
  });
}
export async function leaveRoom(rawName:string,options:Options={}):Promise<void>{
  const name=normalizeRoomName(rawName);
  // Cancel outstanding room reads before queueing the mutation; membership/data
  // is removed only after ACK. A failed leave can reload history normally.
  cancelRoomHistory(name);
  return enqueueAuthenticatedRequest(()=>request('OUT_ROOM',{name},frame=>{
    // Một số phản hồi có tên phòng, một số chỉ có data.mes.
    // Nếu server có tên phòng, bỏ qua phản hồi của phòng khác.
    const receivedName = frame.data && typeof frame.data === 'object' && 'name' in frame.data
      ? (frame.data as {name?:unknown}).name : undefined;
    if (typeof receivedName === 'string' && !sameRoomName(receivedName,name)) return null;
    const result=parseLeaveRoomResponse(frame);if(!result)return null;
    if(result.status==='error')throw new Error(result.message);
    return true;
  },options).then(()=>{cancelRoomHistory(name);}));
}
/** Lịch sử cá nhân và nhóm chia sẻ đúng một hàng đợi vì server dùng cùng event. */
export async function getRoomHistory(rawName:string,page=1,options:Options={}):Promise<{room:RoomHistoryDetails;messages:ChatMessage[];membersError?:string;serverConfirmed:boolean}>{
  const name=normalizeRoomName(rawName);
  assertSoftRoomActive(getAuthenticatedUsername(),name);
  makeRoomHistoryRequest(name,page); // Kiểm tra số trang trước khi gửi.
  const session=currentSessionSignal();
  const controller=new AbortController();
  const key=name.toLowerCase();
  const requests=roomHistoryRequests.get(key)??new Set<AbortController>();
  requests.add(controller);roomHistoryRequests.set(key,requests);
  const abort=()=>controller.abort();
  options.signal?.addEventListener('abort',abort,{once:true});
  session.addEventListener('abort',abort,{once:true});
  if(options.signal?.aborted||session.aborted)abort();
  try {
    const frame=await requestChatHistory(name,page,'room',options.timeoutMs??TIMEOUT,controller.signal,options.fallbackOnTimeout??true,options.fallbackOnMalformed??true);
    assertCurrentSession(session);
    if(controller.signal.aborted)throw new Error('Đã hủy tải lịch sử nhóm.');
    const result=parseRoomHistoryResponse(frame,name);
    if(!result) {websocketService.diagnostic('GET_ROOM_CHAT_MES','room-history-data');throw new Error('Máy chủ trả dữ liệu lịch sử nhóm không đúng định dạng.');}
    if(result.status==='error') {if(frame.status==='error')rejectRoomAccess(name,result.message,session);websocketService.diagnostic('GET_ROOM_CHAT_MES',result.diagnostic);
      if(result.rowsShape) websocketService.diagnostic('GET_ROOM_CHAT_MES',result.rowsShape);
      throw new RoomHistoryReadError(result);}
    const user=getAuthenticatedUsername();
    if(frame.status==='success' && user){
      assertSoftRoomActive(user,name);
      const verified=confirmedRoomMemberNames(result.room.user,result.room.reportedOwner,true).some(member=>member.toLowerCase()===user.trim().toLowerCase());
      const tombstone=verifiedSoftDisband(result.room.name,result.room.reportedOwner, true,result.messages);
      if(tombstone){rememberSoftDisband({user,room:result.room.name,...tombstone,member:verified});throw new SoftDisbandedError();}
      // Older pages matter if an older client kept writing after disband. Bound the
      // extra reads to avoid unbounded history scans on the shared teacher API.
      if(page===1&&options.scanDisbandHistory&&result.messages.length>=50){
        for(let older=2;older<=10;older++){
          const prior=await getRoomHistory(name,older,{...options,scanDisbandHistory:false});
          assertCurrentSession(session);assertSoftRoomActive(user,name);
          if(prior.messages.length<50)break;
        }
      }
      if(verified)confirmRoomAccess(result.room.name,session);
      else markRoomAccessUnverified(name,session);
    }
    websocketService.diagnostic('GET_ROOM_CHAT_MES',result.membersError?'room-history-members':'room-history-ok');
    return {room:result.room,messages:result.messages,membersError:result.membersError,serverConfirmed:frame.status==='success'};
  } finally {
    requests.delete(controller);if(!requests.size && roomHistoryRequests.get(key)===requests)roomHistoryRequests.delete(key);
    options.signal?.removeEventListener('abort',abort);session.removeEventListener('abort',abort);
  }
}
export async function sendRoomMessage(rawName:string,content:string,options:Options={}):Promise<ChatMessage>{
  if(parseSoftDisband(content))throw new Error('Chỉ dùng chức năng giải tán nhóm để gửi sự kiện hệ thống.');
  return sendRoomMessageInternal(rawName,content,options);
}
async function sendRoomMessageInternal(rawName:string,content:string,options:Options={}):Promise<ChatMessage>{
  const name=canonicalRoomName(normalizeRoomName(rawName));
  const payload=makeRoomMessageRequest(name,content).data.data;
  const session=currentSessionSignal();
  return enqueueChatSend(()=>{assertCurrentSession(session);assertSoftRoomActive(getAuthenticatedUsername(),name);if(roomAccessDenied(name))throw new Error('Máy chủ xác nhận bạn chưa là thành viên. Hãy tham gia nhóm lại.');if(roomAccessUnverified(name))throw new Error('Chưa xác minh quyền thành viên nhóm. Hãy làm mới thông tin nhóm.');return request('SEND_CHAT',payload,frame=>{
    if(frame.status==='error') {
      const outer=frame.data as {type?:unknown;to?:unknown;name?:unknown;data?:{type?:unknown;to?:unknown;name?:unknown}}|null;
      const row=outer?.data??outer;
      if(row?.type===0||row?.type==='0'||row?.type==='people'||typeof row?.to==='string'&&row.to.trim().toLowerCase()!==name.toLowerCase()||typeof row?.name==='string'&&typeof row?.to!=='string'&&row.name.trim().toLowerCase()!==getAuthenticatedUsername()?.trim().toLowerCase()&&row.name.trim().toLowerCase()!==name.toLowerCase())return null;
    }
    const result=parseRoomSendResponse(frame,name,content);
    if(!result){if(frame.status==='success')websocketService.diagnostic('SEND_CHAT','ack-incomplete');return null;}
    if(result.status==='error'){rejectRoomAccess(name,result.message,session);throw new Error(result.message);}
    const user=getAuthenticatedUsername();
    if(!user || result.message.senderId.toLowerCase()!==user.toLowerCase())return null;
    const socket=websocketService.getSocket();
    const id=result.message.id;
    if (socket && !id.startsWith('live:')) {
      const seen=groupAcknowledged.get(socket)??new Set<string>();
      const scopedId=JSON.stringify([name.toLowerCase(),id]);
      if (seen.has(scopedId) || options.knownMessageIds?.includes(id)) return null;
      seen.add(scopedId);groupAcknowledged.set(socket,seen);
    }
    websocketService.diagnostic('SEND_CHAT','ack-matched');
    return {...result.message, id:id.startsWith('live:') ? id.replace('live:','ack:') : id, sendStatus:'confirmed' as const};
  },options);});
}

/** Only called after backend capability is explicitly configured. Never substitute OUT_ROOM. */
export async function disbandRoom(rawName:string,eventName:string|undefined,options:Options={}):Promise<void> {
  const event=groupDisbandEvent(eventName);
  if(!event)throw new Error('Máy chủ chưa cung cấp API giải tán nhóm.');
  const name=normalizeRoomName(rawName), session=currentSessionSignal();
  const result=await getRoomHistory(name,1,{...options,fallbackOnTimeout:false,fallbackOnMalformed:false});
  assertCurrentSession(session);
  const user=getAuthenticatedUsername();
  const owner=result.room.reportedOwner??result.room.owner;
  if(!result.serverConfirmed||!user||!owner||!sameRoomName(user,owner))throw new Error('Chỉ trưởng nhóm đã xác minh mới được giải tán nhóm.');
  const requestId=clientId();
  cancelRoomHistory(result.room.name);
  await enqueueAuthenticatedRequest(()=>request(event,{name:result.room.name,requestId},frame=>parseDisbandAck(frame,event,result.room.name,requestId),options));
  assertCurrentSession(session);
  cancelRoomHistory(result.room.name);
}

// Default fallback when the teacher's actual delete endpoint is unavailable.
// Never use OUT_ROOM. A send ACK alone does not prove durable storage.
const softPending=new Map<string,{session:AbortSignal;task:Promise<void>}>();
export function softDisbandRoom(rawName:string,options:Options={}):Promise<void>{
  const name=normalizeRoomName(rawName),session=currentSessionSignal(),key=name.toLowerCase();
  const pending=softPending.get(key);if(pending?.session===session)return pending.task;
  const task=(async()=>{
    const user=getAuthenticatedUsername();if(!user)throw new Error('Cần đăng nhập trước khi giải tán nhóm.');
    if(isSoftDisbanded(user,name))return;
    let result;
    try{result=await getRoomHistory(name,1,{...options,scanDisbandHistory:true,fallbackOnTimeout:false,fallbackOnMalformed:false});}
    catch(error){if(error instanceof SoftDisbandedError&&isSoftDisbanded(user,name))return;throw error;}
    assertCurrentSession(session);
    const owner=result.room.reportedOwner;
    if(!result.serverConfirmed||!owner||!sameRoomName(user,owner))throw new Error('Chỉ trưởng nhóm đã xác minh mới được giải tán nhóm.');
    const content=makeSoftDisbandContent(result.room.name);
    try{await sendRoomMessageInternal(result.room.name,content,options);}
    catch(error){if(!(error instanceof UnconfirmedSendError))throw error;}
    // Read only; no automatic retransmission after an uncertain ACK.
    for(let attempt=0;attempt<3;attempt++){
      assertCurrentSession(session);
      if(isSoftDisbanded(user,name))return;
      try{await getRoomHistory(result.room.name,1,{...options,scanDisbandHistory:false,fallbackOnTimeout:false,fallbackOnMalformed:false});}
      catch(error){if(error instanceof SoftDisbandedError&&isSoftDisbanded(user,name))return;throw error;}
    }
    throw new Error('Chưa xác nhận sự kiện giải tán trong lịch sử máy chủ. Hãy làm mới nhóm trước khi thử lại.');
  })();
  softPending.set(key,{session,task});
  void task.finally(()=>{if(softPending.get(key)?.task===task)softPending.delete(key);}).catch(()=>{});
  return task;
}
