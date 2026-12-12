import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeRoomName,parseCreateRoomResponse} from '../src/services/createRoomProtocol.ts';
import {parseRoomHistoryResponse} from '../src/services/roomChatProtocol.ts';
import {confirmedRoomMemberNames} from '../src/services/roomRoster.ts';
import {readRoomHints,rememberRoomHint} from '../src/services/personalDirectory.ts';
import {normalizeGroupSearch,groupOwnership,assertGroupCanLeave} from '../src/services/groupManagement.ts';
import {WebSocketService} from '../src/services/websocket.ts';
import {GroupRealtimeBuffer} from '../src/services/groupRealtimeBuffer.ts';
const src=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
test('Empty, whitespace, overlength and control-character names produce explicit messages',()=>{
 assert.throws(()=>normalizeRoomName(''),/nhập tên nhóm/);assert.throws(()=>normalizeRoomName(' \t '),/khoảng trắng/);assert.throws(()=>normalizeRoomName('a'.repeat(81)),/80/);assert.throws(()=>normalizeRoomName('a\nb'),/không hợp lệ/);
 assert.equal(normalizeRoomName('  Nhóm ABC  '),'Nhóm ABC');assert.match(src('App.tsx'),/noValidate onSubmit/);assert.match(src('App.tsx'),/if\(!value\)\{setComposeError/);
});
test('Duplicate membership rows from old rooms count unique usernames; contradictory IDs are rejected',()=>{
 const data={name:'Old',own:'Alice',userList:[{id:1,name:'Bob'},{id:2,name:'bob'},{id:3,name:'Carol'}],chatData:[]};
 const history=parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data},'Old');assert.equal(history.status,'success');assert.equal(history.room.user.length,2);assert.deepEqual(confirmedRoomMemberNames(history.room.user,history.room.reportedOwner,true),['Bob','Carol','Alice']);
 const create=parseCreateRoomResponse({event:'CREATE_ROOM',status:'success',data});assert.equal(create.status,'success');assert.equal(create.room.user.length,2);assert.equal(create.room.owner,'Alice');
 const bad=parseCreateRoomResponse({event:'CREATE_ROOM',status:'success',data:{...data,userList:[{id:1,name:'Bob'},{id:1,name:'Carol'}]}});assert.equal(bad.status,'error');
});
test('Owner can be recognized without roster; only verified non-owner can leave',()=>{
 const history=parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data:{name:'Old',own:'Alice',chatData:[]}},'Old');assert.equal(history.status,'success');assert.deepEqual(confirmedRoomMemberNames(history.room.user,history.room.reportedOwner,true),['Alice']);
 assert.equal(groupOwnership('alice',{roomReportedOwner:'Alice',loading:false,error:null}),'owner');assert.throws(()=>assertGroupCanLeave('alice','Alice'),/trưởng nhóm/);assert.doesNotThrow(()=>assertGroupCanLeave('Bob','Alice'));
});
test('Saved candidate hints survive reload, remain isolated by account, and disappear after leave',()=>{
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 rememberRoomHint('Alice','Legacy',true);rememberRoomHint('Alice','legacy',true);assert.deepEqual(readRoomHints('alice'),['legacy']);assert.deepEqual(readRoomHints('Bob'),[]);rememberRoomHint('Alice','Legacy',false);assert.deepEqual(readRoomHints('Alice'),[]);
});
test('Search accent insensitive without changing actual name, with explicit join confirmation',()=>{
 assert.equal(normalizeGroupSearch('Nhóm Ăn Uống'),normalizeGroupSearch('nhom an uong'));assert.match(src('components/ChatList.tsx'),/onJoinSearch\?\.\(name\)/);assert.match(src('App.tsx'),/openCompose\('join'\);setComposeValue\(name\)/);
});
test('Adopting the same socket twice does not dispatch duplicate websocket events',()=>{
 globalThis.WebSocket={OPEN:1,CONNECTING:0};const socket={readyState:1,onmessage:null,onclose:null,onerror:null};const service=new WebSocketService();let received=0;service.on('SEND_CHAT',()=>received++);service.adopt(socket);service.adopt(socket);socket.onmessage({data:JSON.stringify({event:'SEND_CHAT',status:'success',data:{}})});assert.equal(received,1);
});
test('Unverified buffered rooms remain separate; subsequent verification delivers each only once',()=>{
 const b=new GroupRealtimeBuffer(20,1000);const row={name:'Bob',to:'Old',mes:'hi',type:1,createAt:'2026-12-12 10:00:00'};b.push(row,0);b.push({...row},1);b.push({...row,to:'Other'},2);assert.equal(b.drain(['Other'],10).length,1);assert.equal(b.drain(['Old'],11).length,1);assert.equal(b.drain(['Old'],12).length,0);
});
test('P2P UI distinguishes receipt of file metadata from actual download',()=>{
 assert.match(src('components/MediaAttachment.tsx'),/Đã nhận thông tin tệp, chưa tải nội dung/);assert.match(src('components/MediaAttachment.tsx'),/Thử nhận lại/);assert.match(src('services/hybridMediaTransport.ts'),/Người gửi cần online/);
});
