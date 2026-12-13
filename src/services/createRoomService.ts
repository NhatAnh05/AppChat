import { assertSoftRoomActive } from './softGroupDisband.ts';
import { getAuthenticatedUsername } from './loginService.ts';
import { IncompleteRoomSuccess, isSparseRoomSuccess, verifyRoomMembership, recordRoomMutationAck } from './roomMembershipRecovery.ts';
import { currentSessionSignal, assertCurrentSession } from './sessionScope.ts';
import { ensureCorrelatedConnection, enqueueAuthenticatedRequest, quarantineResponse } from './requestCorrelation.ts';
import { normalizeRoomName, parseCreateRoomResponse, type CreatedRoom } from './createRoomProtocol.ts';
import { websocketService } from './websocket.ts';

type CreateRoomOptions = { timeoutMs?: number; signal?: AbortSignal };
const DEFAULT_TIMEOUT_MS = 10000;

// The teacher's CREATE_ROOM response has no request ID. Serialize requests to
// prevent a response for one name being mistaken for another pending create.
let pending: { name: string; promise: Promise<CreatedRoom>; session: AbortSignal } | null = null;

async function sendCreateRoom(name: string, options: CreateRoomOptions): Promise<CreatedRoom> {
  if (options.signal?.aborted) throw new Error('Đã hủy tạo nhóm.');
  const session=currentSessionSignal();
  await ensureCorrelatedConnection(session,'room-membership');
  assertCurrentSession(session);
  if (options.signal?.aborted) throw new Error('Đã hủy tạo nhóm.');
  const socket = websocketService.getSocket();
  if (!socket || !websocketService.isAuthenticated()) throw new Error('Vui lòng đăng nhập trước khi tạo nhóm.');

  return new Promise<CreatedRoom>((resolve, reject) => {
    let finished = false;
    let sent = false;
    // CREATE_ROOM has no request ID. Once a sent request times out, is aborted,
    // or loses its connection, the socket is ambiguous: quarantine it so a late
    // ACK cannot be mistaken for the next group-management operation.
    const quarantineIfSent = () => {
      if (sent) quarantineResponse(socket, 'room-membership');
    };
    const cleanup = () => {
      clearTimeout(timer);
      offMessage();
      offStatus();
      options.signal?.removeEventListener('abort', onAbort);
      session.removeEventListener('abort',onAbort);
    };
    const finish = (error?: Error, room?: CreatedRoom) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (error) reject(error);
      else if (room) resolve(room);
    };
    const onAbort = () => {
      quarantineIfSent();
      finish(new Error('Đã hủy tạo nhóm.'));
    };
    const offMessage = websocketService.on('CREATE_ROOM', (frame) => {
      if (websocketService.getSocket() !== socket || !websocketService.isAuthenticated()) {
        quarantineIfSent();
        finish(new Error('Phiên WebSocket đã thay đổi.'));
        return;
      }
      const result = parseCreateRoomResponse(frame);
      if (!result) return;
      if (result.status === 'error') {
        // An explicit Backend error is a completed response. A success/malformed
        // frame is ambiguous (the room may already exist), so do not reuse this
        // socket for another room-membership mutation.
        if(frame.status==='success' && isSparseRoomSuccess(frame.data,name)){
          recordRoomMutationAck(name,session);quarantineIfSent();finish(new IncompleteRoomSuccess(result.message));return;
        }
        if (frame.status !== 'error') quarantineIfSent();
        finish(new Error(result.message));
        return;
      }
      // No request ID: ignore an unrelated room success (e.g. delayed broadcast).
      if (result.room.name.toLocaleLowerCase() !== name.toLocaleLowerCase()) return;
      recordRoomMutationAck(result.room.name,session);finish(undefined, result.room);
    });
    const offStatus = websocketService.onStatus(status => {
      if (status === 'DISCONNECTED' || status === 'ERROR') {
        quarantineIfSent();
        finish(new Error('Mất kết nối khi tạo nhóm.'));
      }
    });
    const timer = setTimeout(() => {
      quarantineIfSent();
      finish(new Error('Máy chủ không phản hồi CREATE_ROOM.'));
    }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    session.addEventListener('abort',onAbort,{once:true});
    options.signal?.addEventListener('abort', onAbort, {once: true});
    if (options.signal?.aborted) { onAbort(); return; }
    try {
      sent = true;
      websocketService.send('CREATE_ROOM', { name });
    } catch (error) {
      quarantineIfSent();
      finish(error instanceof Error ? error : new Error('Không gửi được CREATE_ROOM.'));
    }
  });
}

export function createRoom(rawName: string, options: CreateRoomOptions = {}): Promise<CreatedRoom> {
  let name: string;
  try { name = normalizeRoomName(rawName); assertSoftRoomActive(getAuthenticatedUsername(),name); }
  catch (error) { return Promise.reject(error); }
  const session=currentSessionSignal();
  if (pending?.session===session) {
    return pending.name === name
      ? pending.promise
      : Promise.reject(new Error('Đang tạo một nhóm khác, vui lòng hoàn tất yêu cầu hiện tại.'));
  }
  const task = enqueueAuthenticatedRequest(() => sendCreateRoom(name, options)).catch(error=>{
    if(error instanceof IncompleteRoomSuccess)return verifyRoomMembership(name,session,options.signal);
    throw error;
  });
  pending = {name, promise:task,session};
  void task.then(() => { if (pending?.promise === task) pending = null; },
    () => { if (pending?.promise === task) pending = null; });
  return task;
}
