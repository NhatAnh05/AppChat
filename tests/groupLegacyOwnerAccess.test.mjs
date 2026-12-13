import test from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map();
globalThis.sessionStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
class Socket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static all = [];
  readyState = 0;
  sent = [];
  onopen = null;
  onclose = null;
  onmessage = null;
  onerror = null;
  constructor() { Socket.all.push(this); }
  open() { this.readyState = 1; this.onopen?.({}); }
  send(raw) { this.sent.push(JSON.parse(raw).data); }
  receive(frame) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  close() { this.readyState = 3; this.onclose?.({}); }
}
globalThis.WebSocket = Socket;
const { loginAccount, disconnectLoginSession } = await import('../src/services/loginService.ts');
const { getRoomHistory, sendRoomMessage } = await import('../src/services/roomChatService.ts');
const { currentSessionSignal } = await import('../src/services/sessionScope.ts');
const { rejectRoomAccess, roomAccessDenied } = await import('../src/services/roomAccessState.ts');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 4; index += 1) await tick(); };
async function login() {
  disconnectLoginSession();
  const pending = loginAccount({ username: 'alice', password: 'test' });
  const socket = Socket.all.at(-1);
  socket.open();
  socket.receive({ event: 'LOGIN', status: 'success', data: { RE_LOGIN_CODE: 'token' } });
  await pending;
  return socket;
}

test('Fresh owner metadata in legacy room history clears stale denial and allows group send', async () => {
  const socket = await login();
  try {
    rejectRoomAccess('Legacy', 'You are not a member of this room', currentSessionSignal());
    assert.equal(roomAccessDenied('Legacy'), true);

    const historyRequest = getRoomHistory('Legacy', 1, { fallbackOnTimeout: false, fallbackOnMalformed: false });
    await settle();
    assert.equal(socket.sent.at(-1).event, 'GET_ROOM_CHAT_MES');
    socket.receive({
      event: 'GET_ROOM_CHAT_MES',
      status: 'success',
      data: { name: 'Legacy', own: 'ALICE', userList: [{ id: 2, name: 'Bob' }], chatData: [] },
    });
    const history = await historyRequest;
    assert.equal(history.room.reportedOwner, 'ALICE');
    assert.equal(roomAccessDenied('Legacy'), false);

    const send = sendRoomMessage('Legacy', 'Owner can send');
    await settle();
    assert.equal(socket.sent.at(-1).event, 'SEND_CHAT');
    socket.receive({ event: 'SEND_CHAT', status: 'success', data: { id: 91, name: 'alice', to: 'Legacy', type: 1, mes: 'Owner can send' } });
    assert.equal((await send).id, '91');
  } finally {
    disconnectLoginSession();
  }
});
