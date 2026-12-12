import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRoomInvitePath,makeRoomInviteCode,resolveRoomJoinInput} from '../src/services/groupInvitation.ts';
import {getConnectionState} from '../src/services/connectionHealth.ts';
const storage=new Map();
globalThis.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
class Socket {
 static OPEN=1;static CONNECTING=0;static CLOSED=3;static instances=[];
 readyState=0;sent=[];onopen=null;onmessage=null;onclose=null;onerror=null;
 constructor(){Socket.instances.push(this)}
 open(){this.readyState=1;this.onopen?.({})}
 send(raw){assert.equal(this.readyState,1);this.sent.push(JSON.parse(raw).data)}
 receive(frame){this.onmessage?.({data:JSON.stringify(frame)})}
 close(){if(this.readyState===3)return;this.readyState=3;this.onclose?.({})}
}
globalThis.WebSocket=Socket;
const {loginAccount,disconnectLoginSession,getAuthenticatedSocket}=await import('../src/services/loginService.ts');
const {readLoginSession}=await import('../src/services/sessionStore.ts');
const {store}=await import('../src/store/store.ts');
const {setCredentials,clearCredentials}=await import('../src/features/auth/authSlice.ts');
const {setGroups}=await import('../src/features/contacts/contactsSlice.ts');
const {fetchRoomChatHistory,addMessage}=await import('../src/features/messages/messagesSlice.ts');
const {isHistoryUnsupported}=await import('../src/services/chatHistoryTransport.ts');
const {sendRoomMessage}=await import('../src/services/roomChatService.ts');
const name='Ăn Uống',chatId='room:'+name,args={username:name,chatId,page:1,force:true};
const member={id:1,name:'tester'};
const tick=()=>new Promise(r=>setTimeout(r,0));
async function login(){disconnectLoginSession();store.dispatch(clearCredentials());const pending=loginAccount({username:'tester',password:'test-only'});const socket=Socket.instances.at(-1);socket.open();socket.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'test-code'}});await pending;store.dispatch(setCredentials({userId:'tester'}));store.dispatch(setGroups([{id:name,name,initials:'ĂN',color:'#555'}]));return socket;}
function end(){disconnectLoginSession();store.dispatch(clearCredentials());}
test('Invite navigation uses local React Router path and opens confirmation on subsequent navigation',()=>{
 const path=makeRoomInvitePath(name);assert.equal(path,`/chat?invite=${makeRoomInviteCode(name)}`);assert.equal(resolveRoomJoinInput('https://example.test'+path),name);
 const item=readFileSync(new URL('../src/components/MessageItem.tsx',import.meta.url),'utf8');
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 assert.match(item,/<Link to=\{makeRoomInvitePath\(invite.name\)\}>/);assert.doesNotMatch(item,/href=\{makeRoomInviteLink/);
 assert.match(app,/setComposeMode\("join"\);\s*setComposeValue\(initialInvite\.slice\(0,450\)\);\s*setComposeError\(""\);\s*setComposeOpen\(true\)/);
 assert.match(app,/\[initialInvite,composeBusy,navigate\]/);
 assert.match(app,/await performVerifiedRoomMembership\(composeMode,roomName,session,existing\?\.name\)/);
});
test('Redux history read with missing chatMess keeps the active socket, roster, existing messages and session',async()=>{
 const socket=await login();try{
  const count=Socket.instances.length;
  store.dispatch(addMessage({id:'42',chatId,senderId:'other',recipientId:name,content:'old',createdAt:'2026-12-05T10:00:00Z',type:1}));
  const pending=store.dispatch(fetchRoomChatHistory(args));await tick();assert.equal(socket.sent.at(-1).event,'GET_ROOM_CHAT_MES');
  socket.receive({event:'GET_ROOM_CHAT_MES',status:'success',data:{name,user:[member]}});
  const result=await pending;assert.equal(result.meta.requestStatus,'rejected');
  assert.match(result.payload.message,/thiếu trường/);assert.equal(Socket.instances.length,count);assert.equal(getAuthenticatedSocket(),socket);assert.equal(getConnectionState(),'connected');assert.equal(readLoginSession().reLoginCode,'test-code');
  assert.equal(store.getState().auth.isAuthenticated,true);const state=store.getState().messages;
  assert.deepEqual(state.historyByChat[chatId].roomMembers,[member]);assert.deepEqual(state.historyByChat[chatId].loadedPages,[]);assert.equal(state.messages[0].id,'42');
  assert.equal(isHistoryUnsupported('room',name),true);
  const send=sendRoomMessage(name,'new');await tick();assert.equal(socket.sent.at(-1).event,'SEND_CHAT');
  socket.receive({event:'SEND_CHAT',status:'success',data:{id:43,name:'tester',to:name,mes:'new',type:1}});assert.equal((await send).id,'43');assert.equal(Socket.instances.length,count);
 }finally{end();}
});
test('Unsupported history event still falls back on the same authenticated connection',async()=>{
 const socket=await login();try{
  const count=Socket.instances.length;const pending=store.dispatch(fetchRoomChatHistory(args));await tick();
  socket.receive({event:'ACTION_NOT_EXIT',status:'error'});await tick();assert.equal(socket.sent.at(-1).event,'CHAT_PEOPLE_GET_MES');
  socket.receive({event:'CHAT_PEOPLE_GET_MES',status:'success',data:{name,user:[member],chatMess:[]}});
  assert.equal((await pending).meta.requestStatus,'fulfilled');assert.equal(Socket.instances.length,count);assert.equal(getAuthenticatedSocket(),socket);
 }finally{end();}
});
test('History timeout does not automatically start RE_LOGIN or retry the read',async t=>{
 const socket=await login();try{
  t.mock.timers.enable({apis:['setTimeout']});const count=Socket.instances.length;const pending=store.dispatch(fetchRoomChatHistory(args));
  for(let i=0;i<80&&socket.sent.at(-1)?.event!=='GET_ROOM_CHAT_MES';i++)await Promise.resolve();
  assert.equal(socket.sent.at(-1).event,'GET_ROOM_CHAT_MES');t.mock.timers.tick(10000);
  const result=await pending;assert.equal(result.meta.requestStatus,'rejected');assert.match(result.payload.message,/chưa phản hồi/);assert.equal(Socket.instances.length,count);assert.equal(getAuthenticatedSocket(),socket);assert.equal(getConnectionState(),'connected');assert.equal(readLoginSession().reLoginCode,'test-code');
 }finally{end();}
});

test('Observed GET_ROOM_CHAT_MES fills Redux history and roster on the first request, without reconnect or duplicate rows',async()=>{
 const socket=await login();try{
  const count=Socket.instances.length;
  const row={id:52,name:'tester',type:1,to:name,mes:'hello',createAt:'2026-12-05 16:56:59'};
  const userList=[member,{id:2,name:'other'}];
  const data={id:502,name,own:'tester',createTime:'2026-11-22 22:17:32.0',chatData:[row],userList};
  for(let i=0;i<2;i++){
   const pending=store.dispatch(fetchRoomChatHistory(args));await tick();
   assert.deepEqual(socket.sent.at(-1),{event:'GET_ROOM_CHAT_MES',data:{name,page:1}});
   socket.receive({event:'GET_ROOM_CHAT_MES',status:'success',data});
   assert.equal((await pending).meta.requestStatus,'fulfilled');
   const state=store.getState().messages;
   assert.equal(state.historyByChat[chatId].error,null);assert.deepEqual(state.historyByChat[chatId].loadedPages,[1]);
   assert.deepEqual(state.historyByChat[chatId].roomMembers,userList);assert.equal(state.historyByChat[chatId].roomMembersError,undefined);
   assert.equal(state.messages.filter(m=>m.chatId===chatId&&m.id==='52').length,1);
  }
  assert.equal(Socket.instances.length,count);assert.equal(getAuthenticatedSocket(),socket);assert.equal(store.getState().auth.isAuthenticated,true);
  assert.equal(socket.sent.some(f=>f.event==='CHAT_PEOPLE_GET_MES'),false);
 }finally{end();}
});
