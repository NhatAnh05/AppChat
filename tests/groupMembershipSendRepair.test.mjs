import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const storage=new Map();
globalThis.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
class Socket {
 static CONNECTING=0;static OPEN=1;static CLOSED=3;static all=[];
 readyState=0;sent=[];onopen=null;onclose=null;onmessage=null;onerror=null;
 constructor(){Socket.all.push(this)}
 open(){this.readyState=1;this.onopen?.({})}
 send(raw){this.sent.push(JSON.parse(raw).data)}
 receive(frame){this.onmessage?.({data:JSON.stringify(frame)})}
 close(){this.readyState=3;this.onclose?.({})}
}
globalThis.WebSocket=Socket;
const {loginAccount,disconnectLoginSession}=await import('../src/services/loginService.ts');
const {createRoom}=await import('../src/services/createRoomService.ts');
const {joinRoom,sendRoomMessage}=await import('../src/services/roomChatService.ts');
const {parseCreateRoomResponse}=await import('../src/services/createRoomProtocol.ts');
const {parseRoomSendResponse}=await import('../src/services/roomChatProtocol.ts');
const {makeGroupContact,mergeRecentMembership,rememberMembership}=await import('../src/services/groupManagement.ts');
const {addMembershipNotice,notices,markConversationNoticesRead}=await import('../src/services/notificationCenter.ts');
const {clientId}=await import('../src/utils/clientId.ts');
const tick=()=>new Promise(r=>setTimeout(r,0));
async function login(){disconnectLoginSession();const p=loginAccount({username:'alice',password:'test'});const s=Socket.all.at(-1);s.open();s.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'token'}});await p;return s;}
const name='Nhóm học tập';const live={name,userList:[{id:'1',name:'alice'}],chatData:[]};
test('CREATE_ROOM accepts live-style aliases and nested payload; conflicting room names rejected',()=>{
 assert.deepEqual(parseCreateRoomResponse({event:'CREATE_ROOM',status:'success',data:{room:live}}),{status:'success',room:{name,user:[{id:1,name:'alice'}],chatMess:[]}});
 assert.equal(parseCreateRoomResponse({event:'CREATE_ROOM',status:'success',data:{name:'Other',room:live}}).status,'error');
});
test('Create then join on the authenticated socket; group text and emoji confirmed by matching realtime packet',async()=>{
 const s=await login();try{
  const created=createRoom(name);await tick();s.receive({event:'CREATE_ROOM',status:'success',data:live});assert.equal((await created).name,name);
  const joined=joinRoom('Other');await tick();s.receive({event:'JOIN_ROOM',status:'success',data:{...live,name:'Other'}});assert.equal((await joined).name,'Other');
  const send=sendRoomMessage('Other','Chào 😀');await tick();const frame=s.sent.at(-1);assert.equal(frame.event,'SEND_CHAT');assert.equal(frame.data.type,'room');assert.equal(frame.data.to,'Other');
  s.receive({event:'SEND_CHAT',data:{id:42,name:'someone',to:'Other',mes:frame.data.mes,type:1}});
  s.receive({event:'SEND_CHAT',data:{id:43,name:'alice',to:'Other',mes:frame.data.mes,type:1}});
  const result=await send;assert.equal(result.id,'43');assert.equal(result.content,'Chào 😀');assert.equal(s.sent.filter(f=>f.event==='SEND_CHAT').length,1);
 }finally{disconnectLoginSession();}
});
for(const [event,operation] of [['CREATE_ROOM',createRoom],['JOIN_ROOM',joinRoom]])test(`${event} sparse success reads actual room roster and history instead of trusting GET_USER_LIST`,async()=>{
 const s=await login();try{
  const p=operation(name);await tick();s.receive({event,status:'success',data:{mes:'OK'}});await tick();assert.equal(s.sent.at(-1).event,'GET_ROOM_CHAT_MES');
  s.receive({event:'GET_ROOM_CHAT_MES',status:'success',data:live});const result=await p;assert.equal(result.name,name);assert.equal(result.membershipVerifiedByHistory,true);assert.equal(s.sent.filter(f=>f.event===event).length,1);
 }finally{disconnectLoginSession();}
});
test('Sparse JOIN cannot fabricate membership when the room roster omits the current account',async()=>{
 const s=await login();try{const p=joinRoom(name);const checked=assert.rejects(p,/chưa xác nhận/);await tick();s.receive({event:'JOIN_ROOM',status:'success',data:{name}});await tick();s.receive({event:'GET_ROOM_CHAT_MES',status:'success',data:{...live,userList:[{id:2,name:'bob'}]}});await checked;}finally{disconnectLoginSession();}
});
test('Confirmed joins survive stale list and confirmed leaves do not reappear; grace expires',()=>{
 const c=makeGroupContact({name}),recent=new Map();rememberMembership(recent,c,true,0);
 assert.deepEqual(mergeRecentMembership([],recent,1000),[c]);assert.deepEqual(mergeRecentMembership([c],recent,2000),[c]);assert.equal(recent.size,0);
 rememberMembership(recent,c,false,3000);assert.deepEqual(mergeRecentMembership([c],recent,4000),[]);assert.deepEqual(mergeRecentMembership([],recent,5000),[]);assert.equal(recent.size,0);
 rememberMembership(recent,c,true,6000);assert.deepEqual(mergeRecentMembership([],recent,67000),[]);
});
test('Statusless packet requires a persistent ID; generic success cannot confirm send',()=>{
 const data={name:'alice',to:name,type:1,mes:'hello'};
 assert.equal(parseRoomSendResponse({event:'SEND_CHAT',data},name,'hello'),null);
 assert.equal(parseRoomSendResponse({event:'SEND_CHAT',status:'success',data:{}},name,'hello'),null);
 assert.equal(parseRoomSendResponse({event:'SEND_CHAT',data:{...data,id:1}},name,'hello').message.id,'1');
});
test('Membership notice persists and is not automatically marked read by opening room',()=>{
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};globalThis.window=new EventTarget();
 addMembershipNotice('alice','Đã tham gia nhóm',`room:${name}`);markConversationNoticesRead('alice',`room:${name}`);
 assert.equal(notices('alice')[0].kind,'group-membership');assert.equal(notices('alice')[0].read,false);assert.equal(notices('bob').length,0);
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');assert.match(app,/lyra-group-toast/);assert.match(app,/addMembershipNotice\(currentUserId,title/);
});
test('Client UUID works on LAN HTTP without randomUUID',()=>{
 const original=globalThis.crypto;Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:original.getRandomValues.bind(original)}});
 try{assert.match(clientId(),/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);assert.notEqual(clientId(),clientId());}finally{Object.defineProperty(globalThis,'crypto',{configurable:true,value:original});}
});

const {performVerifiedRoomMembership}=await import('../src/services/roomMembershipRecovery.ts');
const {currentSessionSignal}=await import('../src/services/sessionScope.ts');
const {roomAccessDenied,onRoomAccessDenied}=await import('../src/services/roomAccessState.ts');
const {parseServerChatMessage}=await import('../src/services/serverMessage.ts');
const {reconnectHistoryPlan}=await import('../src/services/reconnectHistoryPlan.ts');
const history=(name,users=[{id:1,name:'alice'}],rows=[])=>({event:'GET_ROOM_CHAT_MES',status:'success',data:{name,userList:users,chatData:rows}});
const settle=async()=>{for(let i=0;i<4;i++)await tick()};
test('Full JOIN success is not enough: real history denies access, no success notification or send',async()=>{
 const s=await login();try{
  const p=performVerifiedRoomMembership('join','Team',currentSessionSignal());const rejected=assert.rejects(p,/not in room/);
  await settle();assert.equal(s.sent.at(-1).event,'GET_ROOM_CHAT_MES');s.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You not in room'});await settle();assert.equal(s.sent.at(-1).event,'JOIN_ROOM');s.receive({event:'JOIN_ROOM',status:'success',data:{name:'Team',user:live.userList,chatMess:[]}});
  await settle();assert.equal(s.sent.at(-1).event,'GET_ROOM_CHAT_MES');s.receive({event:'GET_ROOM_CHAT_MES',status:'error',data:{mes:'You not in room'}});await rejected;
  assert.equal(roomAccessDenied('Team'),true);await assert.rejects(sendRoomMessage('Team','hello'),/chưa là thành viên/);assert.equal(s.sent.filter(f=>f.event==='SEND_CHAT').length,0);
 }finally{disconnectLoginSession()}
});
test('Listed room is verified first, denied stale membership triggers JOIN, canonical name and fresh history used for sending',async()=>{
 const s=await login();try{
  const p=performVerifiedRoomMembership('join','team',currentSessionSignal(),'Team');await settle();assert.equal(s.sent.at(-1).event,'GET_ROOM_CHAT_MES');
  s.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You are not a member'});await settle();assert.deepEqual(s.sent.at(-1),{event:'JOIN_ROOM',data:{name:'Team'}});
  s.receive({event:'JOIN_ROOM',status:'success',data:{name:'TEAM',user:live.userList,chatMess:[]}});await settle();assert.deepEqual(s.sent.at(-1),{event:'GET_ROOM_CHAT_MES',data:{name:'TEAM',page:1}});
  const row={id:10,name:'alice',to:'TEAM',mes:'server history',type:1,createAt:'2026-12-12 10:00:00'};
  s.receive(history('Other',undefined,[{...row,to:'Other'}]));await settle();s.receive(history('TEAM',undefined,[row]));
  const confirmed=await p;assert.equal(confirmed.name,'TEAM');assert.equal(confirmed.chatMess[0].id,10);assert.equal(confirmed.membershipVerifiedByHistory,true);assert.equal(roomAccessDenied('Team'),false);
  const send=sendRoomMessage(confirmed.name,'hello');await settle();assert.equal(s.sent.at(-1).data.to,'TEAM');s.receive({event:'SEND_CHAT',status:'success',data:{...row,id:11,mes:'hello'}});assert.equal((await send).id,'11');
 }finally{disconnectLoginSession()}
});
test('Nested SEND_CHAT not-member error for the named room revokes access; do not retry automatically',async()=>{
 const s=await login();const denied=[];const off=onRoomAccessDenied((room)=>denied.push(room));try{
  const p=sendRoomMessage('Team','hello');const checked=assert.rejects(p,/not a member/);await settle();
  s.receive({event:'SEND_CHAT',status:'error',data:{name:'Team',type:'room',mes:'You are not a member'}});await checked;
  assert.deepEqual(denied,['Team']);assert.equal(roomAccessDenied('Team'),true);assert.equal(roomAccessDenied('Other'),false);
  await assert.rejects(sendRoomMessage('Team','again'),/chưa là thành viên/);assert.equal(s.sent.filter(f=>f.event==='SEND_CHAT').length,1);
 }finally{off();disconnectLoginSession()}
 const fresh=await login();try{assert.ok(fresh);assert.equal(roomAccessDenied('Team'),false)}finally{disconnectLoginSession()}
});
test('List names are canonical when restoring history; unknown message types cannot route as personal chats',()=>{
 const list=[{name:'Alice',type:0,actionTime:''},{name:'TEAM',type:1,actionTime:''}];
 const plan=reconnectHistoryPlan(list,null,['alice','room:team'],{name:'team',id:'room:team',kind:'group'});
 assert.deepEqual(plan.map(x=>[x.username,x.chatId]),[['TEAM','room:TEAM'],['Alice','Alice']]);
 assert.equal(parseServerChatMessage({name:'bob',to:'alice',mes:'x',type:2}),null);
 assert.equal(parseServerChatMessage({name:'bob',to:'alice',mes:'x'}),null);
});
test('A successful read without the authenticated user cannot verify the join',async()=>{
 const s=await login();try{
  const p=performVerifiedRoomMembership('join','Team',currentSessionSignal());const checked=assert.rejects(p,/chưa xác nhận/);await settle();
  s.receive(history('Team',[{id:2,name:'bob'}]));await settle();assert.equal(s.sent.at(-1).event,'JOIN_ROOM');
  s.receive({event:'JOIN_ROOM',status:'success',data:{name:'Team',user:live.userList,chatMess:[]}});await settle();s.receive(history('Team',[{id:2,name:'bob'}]));await checked;assert.equal(roomAccessDenied('Team'),false);
 }finally{disconnectLoginSession()}
});
test('Full CREATE success must verify the fresh server roster before opening a room',async()=>{
 const s=await login();try{
  const p=performVerifiedRoomMembership('group','NewRoom',currentSessionSignal());await settle();assert.equal(s.sent.at(-1).event,'CREATE_ROOM');
  s.receive({event:'CREATE_ROOM',status:'success',data:{name:'NewRoom',user:live.userList,chatMess:[]}});await settle();assert.equal(s.sent.at(-1).event,'GET_ROOM_CHAT_MES');
  s.receive(history('NewRoom'));const confirmed=await p;assert.equal(confirmed.membershipVerifiedByHistory,true);assert.equal(confirmed.name,'NewRoom');
 }finally{disconnectLoginSession()}
});
test('Status-less roster cannot verify a successful JOIN',async()=>{
 const s=await login();try{
  const p=performVerifiedRoomMembership('join','Team',currentSessionSignal());const checked=assert.rejects(p,/chưa xác nhận/);await settle();
  s.receive(history('Team',[{id:2,name:'bob'}]));await settle();assert.equal(s.sent.at(-1).event,'JOIN_ROOM');
  s.receive({event:'JOIN_ROOM',status:'success',data:{name:'Team',user:live.userList,chatMess:[]}});await settle();const frame=history('Team');delete frame.status;s.receive(frame);await checked;
 }finally{disconnectLoginSession()}
});

test('CREATE_ROOM verifies owner in own even when userList contains only other users',async()=>{
 const s=await login();try{
  const p=performVerifiedRoomMembership('group','NewRoom',currentSessionSignal());await settle();
  s.receive({event:'CREATE_ROOM',status:'success',data:{name:'NewRoom',user:[],chatMess:[]}});await settle();
  const frame=history('NewRoom',[{id:2,name:'Bob'}]);frame.data.own='Alice';s.receive(frame);
  const result=await p;assert.equal(result.owner,'Alice');assert.equal(result.membershipVerifiedByHistory,true);assert.deepEqual(result.user,[{id:2,name:'Bob'}]);assert.equal(roomAccessDenied('NewRoom'),false);
 }finally{disconnectLoginSession();}
});

test('Repeated join on existing old room uses one roster read and no JOIN_ROOM mutation, even when own is the only membership evidence',async()=>{
 const s=await login();try{
  const session=currentSessionSignal();
  const a=performVerifiedRoomMembership('join','Legacy',session);
  const b=performVerifiedRoomMembership('join','legacy',session);
  assert.equal(a,b);await settle();assert.equal(s.sent.at(-1).event,'GET_ROOM_CHAT_MES');
  s.receive({event:'GET_ROOM_CHAT_MES',status:'success',data:{name:'Legacy',own:'Alice',chatData:[]}});
  const result=await a;assert.equal(result.owner,'Alice');assert.equal(result.alreadyMember,true);assert.deepEqual(result.user,[]);assert.equal(s.sent.filter(f=>f.event==='JOIN_ROOM').length,0);
 }finally{disconnectLoginSession();}
});
test('Repeated membership mutation after contradictory ACK is blocked rather than joining twice',async()=>{
 const s=await login();try{
  const session=currentSessionSignal();const p=performVerifiedRoomMembership('join','Legacy',session);const rejected=assert.rejects(p,/not in room/);await settle();
  s.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You not in room'});await settle();
  s.receive({event:'JOIN_ROOM',status:'success',data:{name:'Legacy',user:[{id:1,name:'alice'}],chatMess:[]}});await settle();
  s.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You not in room'});await rejected;
  const second=performVerifiedRoomMembership('join','Legacy',session);const blocked=assert.rejects(second,/không gửi JOIN_ROOM lần nữa/);await settle();
  s.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You not in room'});await blocked;
  assert.equal(s.sent.filter(f=>f.event==='JOIN_ROOM').length,1);
 }finally{disconnectLoginSession();}
});
