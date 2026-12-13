import test from 'node:test';
import assert from 'node:assert/strict';
const storage=new Map();
globalThis.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
const cache=new Map();globalThis.localStorage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
class FakeSocket {
 static CONNECTING=0;static OPEN=1;static CLOSED=3;static instances=[];
 readyState=0;sent=[];onopen=null;onmessage=null;onclose=null;onerror=null;
 constructor(){FakeSocket.instances.push(this)}
 send(input){this.sent.push(JSON.parse(input))}
 open(){this.readyState=1;this.onopen?.({})}
 receive(frame){this.onmessage?.({data:JSON.stringify(frame)})}
 close(){this.readyState=3;this.onclose?.({})}
}
globalThis.WebSocket=FakeSocket;
const {loginAccount,disconnectLoginSession}=await import('../src/services/loginService.ts');
const {softDisbandRoom,getRoomHistory,sendRoomMessage,joinRoom}=await import('../src/services/roomChatService.ts');
const {makeSoftDisbandContent,parseSoftDisband,verifiedSoftDisband,isSoftDisbanded,onSoftDisband}=await import('../src/services/softGroupDisband.ts');
const {isUserMessage}=await import('../src/services/messageWorkspace.ts');
const {performVerifiedRoomMembership}=await import('../src/services/roomMembershipRecovery.ts');
const {currentSessionSignal}=await import('../src/services/sessionScope.ts');
const tick=()=>new Promise(r=>setTimeout(r,0));
async function login(username){disconnectLoginSession();const p=loginAccount({username,password:'ok'});const s=FakeSocket.instances.at(-1);s.open();s.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'token'}});await p;return s;}
const row=(room,content,sender='Alice',id=123)=>({id,name:sender,to:room,mes:content,type:1,createAt:'2026-12-13 12:00:00'});
const history=(s,room,rows=[],owner='Alice')=>s.receive({event:'GET_ROOM_CHAT_MES',status:'success',data:{name:room,own:owner,userList:[{id:2,name:'Bob'}],chatData:rows}});
const id='unique-request-000001';
const mapped=(room,content,sender='Alice',id='123')=>({id,chatId:`room:${room}`,recipientId:room,senderId:sender,content,type:1,createdAt:'2026-12-13 12:00:00'});
test('Marker is hidden control; reject forged sender, other room, local copies and unconfirmed history',()=>{
 const c=makeSoftDisbandContent('Team',id);assert.deepEqual(parseSoftDisband(c),{room:'Team',requestId:id});assert.equal(isUserMessage(mapped('Team',c)),false);
 assert.equal(verifiedSoftDisband('Team','Alice',true,[mapped('Team',c)]).requestId,id);
 for(const r of [mapped('Team',c,'Bob'),mapped('Other',c),mapped('Team',c,'Alice','local:123'),mapped('Team',makeSoftDisbandContent('Other',id))])assert.equal(verifiedSoftDisband('Team','Alice',true,[r]),null);
 assert.equal(verifiedSoftDisband('Team','Alice',false,[mapped('Team',c)]),null);
});
test('Owner sends one ordinary SEND_CHAT and must wait for durable history; duplicate clicks share operation',async()=>{
 const s=await login('Alice'),room='OwnerTeam';let notices=[];const off=onSoftDisband(n=>notices.push(n));
 const p=softDisbandRoom(room),q=softDisbandRoom(room);assert.equal(p,q);await tick();assert.equal(s.sent.at(-1).data.event,'GET_ROOM_CHAT_MES');history(s,room);await tick();
 const sent=s.sent.at(-1).data;assert.equal(sent.event,'SEND_CHAT');assert.equal(sent.data.type,'room');const marker=sent.data.mes;assert.ok(parseSoftDisband(marker));
 s.receive({event:'SEND_CHAT',status:'success',data:row(room,marker)});await tick();assert.equal(isSoftDisbanded('Alice',room),false);assert.equal(s.sent.at(-1).data.event,'GET_ROOM_CHAT_MES');history(s,room,[row(room,marker)]);await p;
 assert.equal(isSoftDisbanded('alice',room.toUpperCase()),true);assert.equal(notices.length,1);assert.equal(s.sent.filter(x=>x.data.event==='SEND_CHAT').length,1);assert.equal(s.sent.some(x=>x.data.event==='OUT_ROOM'),false);
 await assert.rejects(sendRoomMessage(room,'hello'),/giải tán/);await assert.rejects(joinRoom(room),/giải tán/);off();disconnectLoginSession();
});
test('Member cannot disband or send forged system content',async()=>{
 const s=await login('Bob');const p=softDisbandRoom('MemberTeam');await tick();history(s,'MemberTeam');await assert.rejects(p,/Chỉ trưởng nhóm/);
 await assert.rejects(sendRoomMessage('MemberTeam',makeSoftDisbandContent('MemberTeam',id)),/Chỉ dùng/);assert.equal(s.sent.some(x=>x.data.event==='SEND_CHAT'),false);disconnectLoginSession();
});
test('Offline member learns disband from history, once per account, and old invite cannot join',async()=>{
 const s=await login('Bob');const room='OfflineTeam',marker=makeSoftDisbandContent(room,id);const notices=[];const off=onSoftDisband(n=>notices.push(n));
 assert.equal(isSoftDisbanded('Alice',room),false);const p=getRoomHistory(room);await tick();history(s,room,[row(room,marker)]);await assert.rejects(p,/giải tán/);
 assert.equal(notices.length,1);assert.equal(notices[0].member,true);assert.equal(isSoftDisbanded('Bob',room),true);assert.equal(isSoftDisbanded('Alice',room),false);
 await assert.rejects(getRoomHistory(room),/giải tán/);assert.throws(()=>performVerifiedRoomMembership('join',room,currentSessionSignal()),/giải tán/);assert.equal(s.sent.some(x=>x.data.event==='JOIN_ROOM'),false);assert.equal(notices.length,1);off();disconnectLoginSession();
});
test('Forged marker in real history does not disband',async()=>{
 const s=await login('Bob');const room='ForgeryTeam';const p=getRoomHistory(room);await tick();history(s,room,[row(room,makeSoftDisbandContent(room,id),'Bob')]);assert.equal((await p).room.name,room);assert.equal(isSoftDisbanded('Bob',room),false);disconnectLoginSession();
});
test('Marker in older page is detected during initial verification',async()=>{
 const s=await login('Bob');const room='OlderTeam';const p=getRoomHistory(room,1,{scanDisbandHistory:true});await tick();history(s,room,Array.from({length:50},(_,i)=>row(room,'regular','Alice',i+1)));await tick();assert.equal(s.sent.at(-1).data.data.page,2);history(s,room,[row(room,makeSoftDisbandContent(room,id))]);await assert.rejects(p,/giải tán/);disconnectLoginSession();
});
test('ACK without stored event never claims disband success',async()=>{
 const s=await login('Alice'),room='NotPersistedTeam';const p=softDisbandRoom(room);await tick();history(s,room);await tick();const marker=s.sent.at(-1).data.data.mes;s.receive({event:'SEND_CHAT',status:'success',data:row(room,marker)});
 for(let i=0;i<3;i++){await tick();history(s,room);}
 await assert.rejects(p,/Chưa xác nhận/);assert.equal(isSoftDisbanded('Alice',room),false);assert.equal(s.sent.filter(x=>x.data.event==='SEND_CHAT').length,1);disconnectLoginSession();
});
