import test from 'node:test';
import assert from 'node:assert/strict';

const saved = new Map();
globalThis.sessionStorage = {
  getItem: key => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, value),
  removeItem: key => saved.delete(key),
};

class MockSocket {
  static CONNECTING=0; static OPEN=1; static CLOSING=2; static CLOSED=3;
  static all=[];
  readyState=0; onopen=null; onmessage=null; onclose=null; onerror=null; sent=[];
  constructor(url) {this.url=url;MockSocket.all.push(this);}
  send(text) {if(this.readyState!==1) throw new Error('not open');this.sent.push(JSON.parse(text));}
  open() {this.readyState=1;this.onopen?.({});}
  receive(packet) {this.onmessage?.({data:JSON.stringify(packet)});}
  close() {if(this.readyState===3)return;this.readyState=3;this.onclose?.({});}
}
globalThis.WebSocket=MockSocket;
const protocol = await import('../src/services/createRoomProtocol.ts');
const {createRoom} = await import('../src/services/createRoomService.ts');
const {loginAccount, disconnectLoginSession} = await import('../src/services/loginService.ts');
const {websocketService} = await import('../src/services/websocket.ts');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const success=(name='ABC')=>({event:'CREATE_ROOM',status:'success',data:{name,user:[{id:1,name:'author'}],chatMess:[]}});

async function loggedIn() {
  disconnectLoginSession();
  const pending=loginAccount({username:'author',password:'secret'});
  const ws=MockSocket.all.at(-1);
  ws.open();
  ws.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'server-code'}});
  await pending;
  return ws;
}

async function retryAfterAmbiguousRequest(oldSocket, name='Retry') {
  const task=createRoom(name);
  await tick();
  const socket=MockSocket.all.at(-1);
  assert.notEqual(socket,oldSocket,'ambiguous CREATE_ROOM socket must be replaced');
  socket.open();
  socket.receive({event:'RE_LOGIN',status:'success',data:{RE_LOGIN_CODE:'rotated-code'}});
  await tick();
  assert.equal(websocketService.getSocket(),socket,'new socket must be authenticated before CREATE_ROOM');
  return {task,socket};
}

test('API 6 request matches the exact teacher JSON',()=>{
  assert.deepEqual(protocol.makeCreateRoomRequest(' ABC '),{
    action:'onchat',data:{event:'CREATE_ROOM',data:{name:'ABC'}}
  });
});
test('Room names are checked locally before sending',()=>{
  assert.throws(()=>protocol.normalizeRoomName('   '),/tên nhóm/);
  assert.throws(()=>protocol.normalizeRoomName('a'.repeat(81)),/80/);
  assert.throws(()=>protocol.normalizeRoomName('bad\nname'),/không hợp lệ/);
  assert.equal(protocol.normalizeRoomName('  Nhóm học tập  '),'Nhóm học tập');
});
test('Parse teacher CREATE_ROOM success with owner and empty chatMess',()=>{
  assert.deepEqual(protocol.parseCreateRoomResponse(success()),{
    status:'success',room:{name:'ABC',user:[{id:1,name:'author'}],chatMess:[]}
  });
});
test('Parse duplicate room failure from teacher',()=>{
  assert.deepEqual(protocol.parseCreateRoomResponse({event:'CREATE_ROOM',status:'error',mes:'Room Exist or Error'}),
    {status:'error',message:'Room Exist or Error'});
});
test('Reject malformed success and ignore unrelated event',()=>{
  assert.equal(protocol.parseCreateRoomResponse('invalid'),null);
  assert.equal(protocol.parseCreateRoomResponse({event:'GET_USER_LIST',status:'success',data:[]}),null);
  assert.match(protocol.parseCreateRoomResponse({event:'CREATE_ROOM',status:'success',data:{name:'ABC'}}).message,/data\.user/);
  assert.match(protocol.parseCreateRoomResponse({event:'CREATE_ROOM',status:'success',data:{name:'ABC',user:[{id:'wrong',name:'a'}],chatMess:[]}}).message,/data\.user\[0\]\.id/);
});
test('Malformed CREATE_ROOM success shows the exact violated field, without creating a fake room',()=>{
  const frame = (data) => ({event:'CREATE_ROOM',status:'success',data});
  assert.match(protocol.parseCreateRoomResponse(frame(null)).message,/CREATE_ROOM: data không phải đối tượng/);
  assert.match(protocol.parseCreateRoomResponse(frame({user:[],chatMess:[]})).message,/data\.name/);
  assert.match(protocol.parseCreateRoomResponse(frame({name:'A',user:'author',chatMess:[]})).message,/data\.user/);
  assert.match(protocol.parseCreateRoomResponse(frame({name:'A',user:[],chatMess:null})).message,/data\.chatMess/);
  assert.match(protocol.parseCreateRoomResponse(frame({name:'A',user:[null],chatMess:[]})).message,/data\.user\[0\]/);
  assert.match(protocol.parseCreateRoomResponse(frame({name:'A',user:[{id:1}],chatMess:[]})).message,/data\.user\[0\]\.name/);
  assert.deepEqual(protocol.parseCreateRoomResponse({event:'CREATE_ROOM',status:'error',mes:'Room Exist or Error'}),
    {status:'error',message:'Room Exist or Error'});
});
test('CREATE_ROOM reuses LOGIN authenticated socket and waits for real ACK',async()=>{
  const socket=await loggedIn();
  const count=MockSocket.all.length;
  const requested=createRoom('ABC');
  await tick();
  assert.equal(MockSocket.all.length,count);
  assert.equal(websocketService.getSocket(),socket);
  assert.deepEqual(socket.sent.at(-1),protocol.makeCreateRoomRequest('ABC'));
  socket.receive({event:'GET_USER_LIST',status:'success',data:[]});
  socket.receive(success());
  assert.equal((await requested).name,'ABC');
  disconnectLoginSession();
});
test('Cannot create when not logged in, and must not open anonymous socket',async()=>{
  disconnectLoginSession();
  const count=MockSocket.all.length;
  await assert.rejects(createRoom('Private'),/đăng nhập lại/);
  assert.equal(MockSocket.all.length,count);
});
test('Explicit Backend rejection is final and does not quarantine a healthy socket',async()=>{
  const socket=await loggedIn();
  const p=createRoom('Taken'); await tick();
  socket.receive({event:'CREATE_ROOM',status:'error',mes:'Room Exist or Error'});
  await assert.rejects(p,/Room Exist or Error/);

  const retry=createRoom('Available');await tick();
  assert.equal(websocketService.getSocket(),socket,'definitive API error does not require reconnect');
  socket.receive(success('Available'));
  assert.equal((await retry).name,'Available');
  disconnectLoginSession();
});
test('Malformed success is rejected and quarantines the ambiguous socket',async()=>{
  const socket=await loggedIn();
  const p=createRoom('ABC');await tick();
  socket.receive({event:'CREATE_ROOM',status:'success',data:{name:'ABC',user:[],chatMess:'not an array'}});
  await assert.rejects(p,/data\.chatMess/);

  const {task:retry,socket:reconnected}=await retryAfterAmbiguousRequest(socket,'RetryAfterMalformed');
  socket.receive(success('RetryAfterMalformed'));
  await tick();
  reconnected.receive(success('RetryAfterMalformed'));
  assert.equal((await retry).name,'RetryAfterMalformed');
  disconnectLoginSession();
});
test('Unrelated CREATE_ROOM success is ignored until response name matches',async()=>{
  const socket=await loggedIn();
  let fulfilled=false;
  const p=createRoom('My Group').then(room=>{fulfilled=true;return room;});await tick();
  socket.receive(success('Other Group'));await tick();
  assert.equal(fulfilled,false);
  socket.receive(success('My Group'));
  assert.equal((await p).name,'My Group');
  disconnectLoginSession();
});
test('Double click reuses the in-flight request and cannot create two groups',async()=>{
  const socket=await loggedIn();
  const first=createRoom('Same');
  const second=createRoom('Same');
  assert.equal(first,second);
  await tick();
  assert.equal(socket.sent.filter(packet=>packet.data.event==='CREATE_ROOM').length,1);
  socket.receive(success('Same'));
  await Promise.all([first,second]);
  disconnectLoginSession();
});
test('A different group cannot be created before the previous response',async()=>{
  const socket=await loggedIn();
  const first=createRoom('A');
  await assert.rejects(createRoom('B'),/Đang tạo một nhóm khác/);
  await tick();socket.receive(success('A'));await first;
  disconnectLoginSession();
});
test('Timeout quarantines the socket; retry uses RE_LOGIN and ignores a late ACK from the old socket',async()=>{
  const socket=await loggedIn();
  const first=createRoom('Timeout',{timeoutMs:5});
  await assert.rejects(first,/không phản hồi/);

  const {task:second,socket:reconnected}=await retryAfterAmbiguousRequest(socket,'Retry');
  socket.receive(success('Retry')); // stale response on the old socket must be ignored
  await tick();
  reconnected.receive(success('Retry'));
  assert.equal((await second).name,'Retry');
  disconnectLoginSession();
});
test('Connection close before ACK rejects the request',async()=>{
  const socket=await loggedIn();
  const task=createRoom('Closed');await tick();socket.close();
  await assert.rejects(task,/Mất kết nối/);
  disconnectLoginSession();
});
test('Abort after send quarantines the socket before another CREATE_ROOM',async()=>{
  const socket=await loggedIn();
  const controller=new AbortController();
  const task=createRoom('Cancelled',{signal:controller.signal});await tick();
  assert.equal(socket.sent.at(-1).data.event,'CREATE_ROOM');
  controller.abort();
  await assert.rejects(task,/Đã hủy/);

  const {task:second,socket:reconnected}=await retryAfterAmbiguousRequest(socket,'New');
  socket.receive(success('New')); // stale response from cancelled request cannot complete retry
  await tick();
  reconnected.receive(success('New'));
  assert.equal((await second).name,'New');
  disconnectLoginSession();
});


test('Tên nhóm có giới hạn 80 ký tự và từ chối ký tự điều khiển, xuống dòng Unicode', async () => {
  const { normalizeRoomName, MAX_ROOM_NAME_LENGTH } = await import('../src/services/createRoomProtocol.ts');
  assert.equal(MAX_ROOM_NAME_LENGTH, 80);
  assert.equal(Array.from(normalizeRoomName('😀'.repeat(80))).length, 80);
  assert.throws(() => normalizeRoomName('😀'.repeat(81)), /80/);
  assert.throws(() => normalizeRoomName('Tên\u0085nhóm'), /ký tự không hợp lệ/);
  assert.throws(() => normalizeRoomName('Tên\u2028nhóm'), /ký tự không hợp lệ/);
});
