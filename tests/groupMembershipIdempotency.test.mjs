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
const { performVerifiedRoomMembership } = await import('../src/services/roomMembershipRecovery.ts');
const { currentSessionSignal } = await import('../src/services/sessionScope.ts');
const { rejectRoomAccess } = await import('../src/services/roomAccessState.ts');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => new Promise(resolve => setTimeout(resolve, 200));
async function login() {
  disconnectLoginSession();
  const pending = loginAccount({ username: 'alice', password: 'test' });
  const socket = Socket.all.at(-1);
  socket.open();
  socket.receive({ event: 'LOGIN', status: 'success', data: { RE_LOGIN_CODE: 'token' } });
  await pending;
  return socket;
}
const history = (name, users, rows = []) => ({
  event: 'GET_ROOM_CHAT_MES',
  status: 'success',
  data: { name, userList: users, chatData: rows },
});

test('Existing membership in a complete server roster does not send JOIN_ROOM again', async () => {
  const socket = await login();
  try {
    const pending = performVerifiedRoomMembership('join', 'Legacy', currentSessionSignal(), 'Legacy');
    await settle();
    assert.equal(socket.sent.at(-1).event, 'GET_ROOM_CHAT_MES');
    socket.receive(history('Legacy', [{ id: 1, name: 'alice' }, { id: 2, name: 'Bob' }]));
    const result = await pending;
    assert.equal(result.alreadyMember, true);
    assert.equal(result.user.length, 2);
    assert.equal(socket.sent.filter(frame => frame.event === 'JOIN_ROOM').length, 0);
  } finally {
    disconnectLoginSession();
  }
});

test('An incomplete server roster is unknown and cannot trigger another JOIN_ROOM', async () => {
  const socket = await login();
  try {
    const pending = performVerifiedRoomMembership('join', 'Legacy', currentSessionSignal(), 'Legacy');
    const rejected = assert.rejects(pending, /danh sách thành viên đầy đủ|Không gửi yêu cầu tham gia lần nữa/);
    await settle();
    assert.equal(socket.sent.at(-1).event, 'GET_ROOM_CHAT_MES');
    socket.receive({
      event: 'GET_ROOM_CHAT_MES',
      status: 'success',
      data: { name: 'Legacy', own: 'Bob', chatData: [] },
    });
    await rejected;
    assert.equal(socket.sent.filter(frame => frame.event === 'JOIN_ROOM').length, 0);
  } finally {
    disconnectLoginSession();
  }
});


test('A stale membership denial plus an incomplete positive read still cannot trigger JOIN_ROOM', async () => {
  const socket = await login();
  try {
    rejectRoomAccess('Legacy', 'You are not a member of this room', currentSessionSignal());
    const pending = performVerifiedRoomMembership('join', 'Legacy', currentSessionSignal(), 'Legacy');
    const rejected = assert.rejects(pending, /chưa xác nhận được danh sách thành viên đầy đủ/);
    await settle();
    assert.equal(socket.sent.at(-1).event, 'GET_ROOM_CHAT_MES');
    socket.receive({
      event: 'GET_ROOM_CHAT_MES', status: 'success',
      data: { name: 'Legacy', own: 'Bob', chatData: [] },
    });
    await rejected;
    assert.equal(socket.sent.filter(frame => frame.event === 'JOIN_ROOM').length, 0);
  } finally {
    disconnectLoginSession();
  }
});
