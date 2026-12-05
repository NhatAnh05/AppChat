import test from 'node:test';
import assert from 'node:assert/strict';
const session=new Map();
globalThis.sessionStorage={getItem:key=>session.get(key)??null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
class FakeSocket {
 static CONNECTING=0; static OPEN=1; static CLOSED=3; static instances=[];
 readyState=0;sent=[];onopen=null;onmessage=null;onclose=null;onerror=null;
 constructor(url){this.url=url;FakeSocket.instances.push(this)}
 send(input){if(this.readyState!==1)throw new Error('closed');this.sent.push(JSON.parse(input))}
 open(){this.readyState=1;this.onopen?.({})}
 receive(frame){this.onmessage?.({data:JSON.stringify(frame)})}
 close(){this.readyState=3;this.onclose?.({})}
}
globalThis.WebSocket=FakeSocket;
const {loginAccount,disconnectLoginSession}=await import('../src/services/loginService.ts');
const {joinRoom,leaveRoom,getRoomHistory,sendRoomMessage}=await import('../src/services/roomChatService.ts');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const room=(name='ABC')=>({name,user:[{id:1,name:'owner'},{id:2,name:'participant'}],chatMess:[]});
async function login(){disconnectLoginSession();const p=loginAccount({username:'participant',password:'ok'});const s=FakeSocket.instances.at(-1);s.open();s.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'token'}});await p;return s}
test('JOIN_ROOM uses the authenticated socket and waits for confirmed membership',async()=>{const s=await login(),count=FakeSocket.instances.length;p: {const p=joinRoom('ABC');await tick();assert.equal(FakeSocket.instances.length,count);assert.deepEqual(s.sent.at(-1),{action:'onchat',data:{event:'JOIN_ROOM',data:{name:'ABC'}}});s.receive({event:'JOIN_ROOM',status:'success',data:room()});assert.equal((await p).name,'ABC')}disconnectLoginSession()});
test('JOIN_ROOM error does not create phantom group',async()=>{const s=await login();const p=joinRoom('NoRoom');await tick();s.receive({event:'JOIN_ROOM',status:'error',mes:'Room not found'});await assert.rejects(p,/Room not found/);disconnectLoginSession()});
test('JOIN_ROOM ignores a different room ACK and accepts trimmed case-insensitive room name',async()=>{const s=await login();const p=joinRoom('ABC');await tick();let settled=false;void p.then(()=>{settled=true});s.receive({event:'JOIN_ROOM',status:'success',data:room('OTHER')});await tick();assert.equal(settled,false);s.receive({event:'JOIN_ROOM',status:'success',data:{...room('abc'),name:' abc '}});assert.equal((await p).name,'abc');disconnectLoginSession()});
test('OUT_ROOM owner rejection is shown, not treated as a leave',async()=>{const s=await login();const p=leaveRoom('ABC');await tick();s.receive({event:'OUT_ROOM',status:'error',mes:'room owner'});await assert.rejects(p,/owner/);disconnectLoginSession()});
test('OUT_ROOM successful response resolves',async()=>{const s=await login();const p=leaveRoom('ABC');await tick();s.receive({event:'OUT_ROOM',status:'success',data:{mes:'You left the room successfully!'}});await p;disconnectLoginSession()});
test('OUT_ROOM accepts a whitespace-padded case-insensitive room name',async()=>{const s=await login();const p=leaveRoom('ABC',{timeoutMs:100});await tick();s.receive({event:'OUT_ROOM',status:'success',data:{name:' abc ',mes:'You left the room successfully!'}});await p;disconnectLoginSession()});
test('CHAT_PEOPLE_GET_MES requests page, keeps server id and maps history',async()=>{const s=await login();const p=getRoomHistory('ABC',2);await tick();assert.deepEqual(s.sent.at(-1),{action:'onchat',data:{event:'CHAT_PEOPLE_GET_MES',data:{name:'ABC',page:2}}});s.receive({event:'CHAT_PEOPLE_GET_MES',status:'success',data:{...room(),chatMess:[{id:22,name:'owner',to:'ABC',mes:'Hello',type:1,createAt:'2026-11-02 10:00:00'}]}});const result=await p;assert.equal(result.messages[0].id,'22');disconnectLoginSession()});
test('API 9 only falls back to legacy event after ACTION_NOT_EXIT', async () => {
 const socket = await login();
 const pending = getRoomHistory('ABC', 1);
 await tick();
 assert.equal(socket.sent.at(-1).data.event, 'CHAT_PEOPLE_GET_MES');
 socket.receive({event:'ACTION_NOT_EXIT',status:'error',mes:'Unknown action'});
 await tick();
 assert.equal(socket.sent.at(-1).data.event, 'GET_ROOM_CHAT_MES');
 socket.receive({event:'GET_ROOM_CHAT_MES',status:'success',data:room()});
 assert.equal((await pending).room.name, 'ABC');
 disconnectLoginSession();
});
test('API 9 falls back when ACTION_NOT_EXIT is carried in the requested event error frame', async () => {
 const socket = await login();
 const pending = getRoomHistory('ABC', 1);
 await tick();
 assert.equal(socket.sent.at(-1).data.event, 'CHAT_PEOPLE_GET_MES');
 socket.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'ACTION_NOT_EXIT'});
 await tick();
 assert.equal(socket.sent.at(-1).data.event, 'GET_ROOM_CHAT_MES');
 socket.receive({event:'GET_ROOM_CHAT_MES',status:'success',data:room()});
 assert.equal((await pending).room.name, 'ABC');
 disconnectLoginSession();
});
test('API 9 does not fallback after a real room-not-found Backend error', async () => {
 const socket = await login();
 const pending = getRoomHistory('MissingRoom', 1);
 await tick();
 socket.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'Room not found'});
 await assert.rejects(pending,/Room not found/);
 assert.deepEqual(socket.sent.filter(f=>f.data.event==='GET_ROOM_CHAT_MES'||f.data.event==='CHAT_PEOPLE_GET_MES').map(f=>f.data.event),['CHAT_PEOPLE_GET_MES']);
 disconnectLoginSession();
});
test('SEND_CHAT room waits for matching group broadcast',async()=>{const s=await login();const p=sendRoomMessage('ABC','Hello');await tick();assert.deepEqual(s.sent.at(-1),{action:'onchat',data:{event:'SEND_CHAT',data:{type:'room',to:'ABC',mes:'Hello'}}});s.receive({event:'SEND_CHAT',status:'success',data:{name:'owner',to:'DIFFERENT',mes:'Hello',type:1}});s.receive({event:'SEND_CHAT',status:'success',data:{name:'participant',to:'ABC',mes:'Hello',type:1}});const result=await p;assert.equal(result.content,'Hello');disconnectLoginSession()});
test('SEND_CHAT denied when user not a group member',async()=>{const s=await login();const p=sendRoomMessage('ABC','msg');await tick();s.receive({event:'SEND_CHAT',status:'error',mes:'You are not in this room!'});await assert.rejects(p,/not in this room/);disconnectLoginSession()});
test('Timeout with fallback explicitly disabled does not retry API 9',async()=>{const s=await login();const p=getRoomHistory('ABC',1,{timeoutMs:3,fallbackOnTimeout:false});await assert.rejects(p,/chưa phản hồi/);assert.deepEqual(s.sent.filter(f=>f.data.event==='GET_ROOM_CHAT_MES'||f.data.event==='CHAT_PEOPLE_GET_MES').map(f=>f.data.event),['CHAT_PEOPLE_GET_MES']);assert.equal(s.readyState,1);disconnectLoginSession()});
test('Logout connection closes pending operation',async()=>{const s=await login();const p=joinRoom('ABC');await tick();s.close();await assert.rejects(p,/Mất kết nối/);disconnectLoginSession()});

test('OUT_ROOM ignores a confirmation for a different named room', async () => {
 const socket = await login();
 const pending = leaveRoom('Room A');
 await tick();
 let settled = false;
 void pending.then(() => { settled = true; });
 socket.receive({ event: 'OUT_ROOM', status: 'success', data: { name: 'Room B', mes: 'You left the room successfully!' } });
 await tick();
 assert.equal(settled, false);
 socket.receive({ event: 'OUT_ROOM', status: 'success', data: { name: 'Room A', mes: 'You left the room successfully!' } });
 await pending;
 disconnectLoginSession();
});

test('OUT_ROOM rejects invalid room name locally without sending a packet', async () => {
 const socket = await login();
 const count = socket.sent.length;
 await assert.rejects(leaveRoom('   '), /tên nhóm/);
 assert.equal(socket.sent.length, count);
 disconnectLoginSession();
});

// The documented API has the same success event for both people and room reads.
async function reconnectAfterMalformed(old) {
  const deadline=Date.now()+1000;
  while(FakeSocket.instances.at(-1)===old && Date.now()<deadline) await tick();
  const fresh=FakeSocket.instances.at(-1);
  assert.notEqual(fresh,old);
  fresh.open();
  assert.equal(fresh.sent.at(-1).data.event,'RE_LOGIN');
  fresh.receive({event:'RE_LOGIN',status:'success',data:{RE_LOGIN_CODE:'next-token'}});
  await tick();
  return fresh;
}
const historyFrame=(event,data)=>({event,status:'success',data});
const vietnameseRoom='Ăn Uống';
const groupRow={id:91,name:'participant',to:vietnameseRoom,mes:'sample',type:1,createAt:'2026-11-29 10:00:00'};
test('Room fix: exact Excel request, invalid chatMess retries one read on a fresh authenticated socket, then caches only valid alias',async()=>{
 const old=await login();
 try {
  const pending=getRoomHistory(vietnameseRoom,2,{timeoutMs:1000});
  await tick();assert.deepEqual(old.sent.at(-1).data,{event:'CHAT_PEOPLE_GET_MES',data:{name:vietnameseRoom,page:2}});
  old.receive(historyFrame('CHAT_PEOPLE_GET_MES',{...room(vietnameseRoom),chatMess:null}));
  const fresh=await reconnectAfterMalformed(old);
  assert.deepEqual(fresh.sent.at(-1).data,{event:'GET_ROOM_CHAT_MES',data:{name:vietnameseRoom,page:2}});
  old.receive(historyFrame('CHAT_PEOPLE_GET_MES',{...room(vietnameseRoom),chatMess:[{...groupRow,id:90}]}));
  fresh.receive(historyFrame('GET_ROOM_CHAT_MES',{...room('Other'),chatMess:[]}));
  fresh.receive(historyFrame('GET_ROOM_CHAT_MES',{...room(vietnameseRoom),chatMess:[groupRow]}));
  assert.equal((await pending).messages[0].id,'91');
  const next=getRoomHistory(vietnameseRoom,3);await tick();assert.equal(fresh.sent.at(-1).data.event,'GET_ROOM_CHAT_MES');
  fresh.receive(historyFrame('GET_ROOM_CHAT_MES',room(vietnameseRoom)));assert.deepEqual((await next).messages,[]);
 }finally{disconnectLoginSession();}
});
test('Room fix: if both reads have malformed history, preserve valid roster and expose exact shape without marking empty',async()=>{
 const old=await login();
 try {
  const pending=getRoomHistory(vietnameseRoom,1,{timeoutMs:1000});
  const checked=assert.rejects(pending,error=>{assert.match(error.message,/thiếu trường/);assert.deepEqual(error.members,room(vietnameseRoom).user);return true;});
  await tick();old.receive(historyFrame('CHAT_PEOPLE_GET_MES',{...room(vietnameseRoom),chatMess:null}));
  const fresh=await reconnectAfterMalformed(old);
  fresh.receive(historyFrame('GET_ROOM_CHAT_MES',{name:vietnameseRoom,user:room(vietnameseRoom).user}));
  await checked;
  assert.equal(fresh.sent.filter(f=>f.data.event==='GET_ROOM_CHAT_MES').length,1);
 }finally{disconnectLoginSession();}
});
test('Room fix: explicit denial on fallback does not expose roster from malformed first response',async()=>{
 const old=await login();
 try {
  const pending=getRoomHistory(vietnameseRoom,1,{timeoutMs:1000});
  const checked=assert.rejects(pending,error=>{assert.match(error.message,/not in room/);assert.equal(error.members,undefined);return true;});
  await tick();old.receive(historyFrame('CHAT_PEOPLE_GET_MES',{...room(vietnameseRoom),chatMess:null}));
  const fresh=await reconnectAfterMalformed(old);
  fresh.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You not in room'});
  await checked;
 }finally{disconnectLoginSession();}
});
test('Room fix: unsupported fallback retains malformed page error, not permanently unsupported',async()=>{
 const old=await login();
 try {
  const pending=getRoomHistory(vietnameseRoom,1,{timeoutMs:1000});
  const checked=assert.rejects(pending,/máy chủ trả null/);
  await tick();old.receive(historyFrame('CHAT_PEOPLE_GET_MES',{...room(vietnameseRoom),chatMess:null}));
  const fresh=await reconnectAfterMalformed(old);
  fresh.receive({event:'ACTION_NOT_EXIT',status:'error'});await checked;
  const retry=getRoomHistory(vietnameseRoom,1);await tick();assert.equal(fresh.sent.at(-1).data.event,'CHAT_PEOPLE_GET_MES');
  fresh.receive(historyFrame('CHAT_PEOPLE_GET_MES',room(vietnameseRoom)));assert.deepEqual((await retry).messages,[]);
 }finally{disconnectLoginSession();}
});
test('Room fix: partial roster does not load page or delete previous messages; after leave late rejection is ignored',async()=>{
 const {rootReducer}=await import('../src/store/store.ts');
 const {setCredentials}=await import('../src/features/auth/authSlice.ts');
 const {setGroups,removeGroup}=await import('../src/features/contacts/contactsSlice.ts');
 const {fetchRoomChatHistory}=await import('../src/features/messages/messagesSlice.ts');
 const chatId='room:'+vietnameseRoom, args={username:vietnameseRoom,chatId,page:1};
 let state=rootReducer(undefined,setCredentials({userId:'participant'}));
 state=rootReducer(state,setGroups([{id:vietnameseRoom,name:vietnameseRoom,initials:'ĂN',color:'#333'}]));
 const older={...args,page:2};
 state=rootReducer(state,fetchRoomChatHistory.pending('older',older));
 const saved={id:'91',chatId,senderId:'participant',recipientId:vietnameseRoom,content:'sample',createdAt:'2026-11-29T03:00:00Z',type:1};
 state=rootReducer(state,fetchRoomChatHistory.fulfilled({chatId,page:2,messages:[saved]},'older',older));
 state=rootReducer(state,fetchRoomChatHistory.pending('a',args));
 const payload={message:'bad page',roomMembers:room(vietnameseRoom).user};
 state=rootReducer(state,fetchRoomChatHistory.rejected(null,'a',args,payload));
 assert.deepEqual(state.messages.historyByChat[chatId].loadedPages,[2]);
 assert.deepEqual(state.messages.messages.map(m=>m.id),['91']);
 assert.deepEqual(state.messages.historyByChat[chatId].roomMembers,payload.roomMembers);
 assert.equal(state.messages.historyByChat[chatId].roomMembersError,undefined);
 assert.equal(state.messages.historyByChat[chatId].error,'bad page');
 state=rootReducer(state,fetchRoomChatHistory.pending('b',args));
 state=rootReducer(state,removeGroup(vietnameseRoom));
 state=rootReducer(state,fetchRoomChatHistory.rejected(null,'b',args,payload));
 assert.equal(state.messages.historyByChat[chatId],undefined);
});

test('Room history cooldown is scoped to failed room, not all groups',async()=>{
 const old=await login();
 try{
  const {isHistoryUnsupported}=await import('../src/services/chatHistoryTransport.ts');
  const pending=getRoomHistory(vietnameseRoom,1,{timeoutMs:1000,fallbackOnMalformed:false});
  const checked=assert.rejects(pending,/thiếu trường/);
  await tick();old.receive(historyFrame('CHAT_PEOPLE_GET_MES',{name:vietnameseRoom}));await checked;
  assert.equal(isHistoryUnsupported('room',vietnameseRoom),true);
  assert.equal(isHistoryUnsupported('room','ABC'),false);
  const next=getRoomHistory('ABC',1);await tick();old.receive(historyFrame('CHAT_PEOPLE_GET_MES',room('ABC')));assert.equal((await next).room.name,'ABC');
 }finally{disconnectLoginSession();}
});

test('Room history fallback preserves verified roster when alternate lacks both fields',async()=>{
 const old=await login();
 try{
  const pending=getRoomHistory(vietnameseRoom,1,{timeoutMs:1000});
  const checked=assert.rejects(pending,error=>{assert.deepEqual(error.members,room(vietnameseRoom).user);assert.match(error.message,/thiếu trường/);return true;});
  await tick();old.receive(historyFrame('CHAT_PEOPLE_GET_MES',{name:vietnameseRoom,user:room(vietnameseRoom).user}));
  const fresh=await reconnectAfterMalformed(old);
  fresh.receive(historyFrame('GET_ROOM_CHAT_MES',{name:vietnameseRoom}));await checked;
 }finally{disconnectLoginSession();}
});
