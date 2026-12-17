import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RoomHistoryHintQueue,roomBroadcastNeedsHistory,roomHistoryHint,newRoomHistoryRows} from '../src/services/roomRealtimeHistory.ts';
import {parseRoomHistoryResponse} from '../src/services/roomChatProtocol.ts';
import {realtimeMessageId} from '../src/services/serverMessage.ts';
import {mergeChatHistory} from '../src/services/chatHistoryReconciliation.ts';
import {stampMediaTransmission} from '../src/services/mediaTransmission.ts';
import {makeMediaMessage} from '../src/services/mediaMessages.ts';
import reducer,{addMessage,fetchRoomChatHistory} from '../src/features/messages/messagesSlice.ts';
const room='Ăn Uống',chatId=`room:${room}`,at=Date.parse('2026-12-17T08:21:00Z');
const wire={name:'TuanAnh',to:room,mes:'hihi',type:1};
const args={username:room,chatId,page:1,force:true};
const hint=roomHistoryHint(wire,at);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check){for(let i=0;i<100;i++){if(check())return;await delay(5);}assert.ok(check(),'queue did not settle');}
function page(rows){const result=parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data:{name:room,own:'TuanAnh',userList:[{id:1,name:'TuanAnh'},{id:2,name:'TuyetMinh'}],chatData:rows.map(([id,mes])=>({...wire,id,mes,createAt:'2026-12-17 08:21:00'}))}},room);assert.equal(result?.status,'success');return result.messages;}
function load(state,rows,requestId){state=reducer(state,fetchRoomChatHistory.pending(requestId,args));return reducer(state,fetchRoomChatHistory.fulfilled({chatId,page:1,messages:rows,roomMembers:[{id:1,name:'TuanAnh'},{id:2,name:'TuyetMinh'}],roomServerConfirmed:true,roomOwner:'TuanAnh'},requestId,args));}

test('Room broadcast in Excel has no occurrence identity; a timestamp alone is not enough',()=>{
 assert.equal(roomBroadcastNeedsHistory(wire),true);
 assert.equal(roomBroadcastNeedsHistory({...wire,createAt:'2026-12-17 08:21:00'}),true);
 assert.equal(roomBroadcastNeedsHistory({...wire,id:12}),false);
 assert.equal(roomBroadcastNeedsHistory({...wire,id:'live:fake'}),true);
 assert.equal(roomBroadcastNeedsHistory({...wire,id:' '}),true);
 assert.equal(roomBroadcastNeedsHistory({...wire,type:0}),false);
 const media=stampMediaTransmission(makeMediaMessage([{kind:'image',url:'https://res.cloudinary.com/demo/image/upload/v123/unique.jpg',name:'photo.jpg'}]));
 assert.equal(roomBroadcastNeedsHistory({...wire,mes:media}),false);
});
test('Reproduce old ghost bubble, then three hihi broadcasts resolve to two saved hihi rows and hello without F5',async()=>{
 const authoritative=page([[101,'hihi'],[102,'hihi'],[103,'hello']]);
 const provisional=Array.from({length:3},()=>({...authoritative[0],id:realtimeMessageId(wire)}));
 assert.equal(new Set(provisional.map(m=>m.id)).size,3);
 assert.equal(mergeChatHistory(provisional,authoritative).filter(m=>m.content==='hihi').length,5,'old merger cannot safely pair three ambiguous occurrences to two saved rows');
 let state=reducer(undefined,{type:'init'});let reads=0;
 const q=new RoomHistoryHintQueue(1,[1]);
 const receive=packet=>{if(roomBroadcastNeedsHistory(packet))q.enqueue(room,roomHistoryHint(packet,at),async()=>{reads++;state=load(state,authoritative,`read-${reads}`);return 'done';});else state=reducer(state,addMessage({...authoritative[0],id:realtimeMessageId(packet)}));};
 receive(wire);receive(wire);receive(wire);receive({...wire,mes:'hello'});
 assert.equal(state.messages.length,0,'ambiguous events never create fake rows');
 await until(()=>reads===1);
 assert.deepEqual(state.messages.map(m=>m.content),['hihi','hihi','hello']);
 receive(wire);await until(()=>reads===2);
 assert.deepEqual(state.messages.map(m=>m.id),['101','102','103']);
 assert.deepEqual(state.messages.map(m=>m.content),['hihi','hihi','hello']);
 q.clear();
});
test('History-first or replay generates no duplicate notification; distinct new server IDs survive same text and time',()=>{
 const rows=page([[101,'hihi'],[102,'hihi'],[103,'hello']]);
 const hints=[hint,roomHistoryHint({...wire,mes:'hello'},at)];
 assert.deepEqual(newRoomHistoryRows(rows,chatId,new Set(['101']),hints).map(m=>m.id),['102','103']);
 assert.deepEqual(newRoomHistoryRows(rows,chatId,new Set(rows.map(m=>m.id)),hints),[]);
 assert.deepEqual(newRoomHistoryRows([...rows,{...rows[0],id:'99',chatId:'room:other'},{...rows[0],id:'live:1'},{...rows[0],id:'88',senderId:'Other'},{...rows[0],id:'77',createdAt:'2026-12-16 08:21:00'},{...rows[0],id:'66',backupOriginalId:'55'}],chatId,new Set(),[hint]).map(m=>m.id),['101','102']);
});
test('A broadcast during a pending read requests a follow-up; no overlapping reads per room',async()=>{
 const q=new RoomHistoryHintQueue(1,[1]);let reads=0,release;const pending=new Promise(resolve=>{release=resolve;});
 q.enqueue(room,hint,async()=>{reads++;await pending;return 'done';});await until(()=>reads===1);
 q.enqueue(room,roomHistoryHint({...wire,mes:'hello'},at),async()=>{reads++;return 'done';});await delay(15);assert.equal(reads,1);
 release();await until(()=>reads===2);q.clear();
});
test('Bounded retries preserve hints from an overlapping burst, and discard invalidates in-flight callbacks',async()=>{
 const q=new RoomHistoryHintQueue(1,[1]);let reads=0,release;let stillActive=true;const wait=new Promise(resolve=>{release=resolve;});
 q.enqueue(room,hint,async(hints,active)=>{reads++;if(reads===1){await wait;return 'retry';}assert.deepEqual(hints.map(h=>h.content),['hihi','hello']);stillActive=active();return 'retry';});await until(()=>reads===1);
 q.enqueue(room,roomHistoryHint({...wire,mes:'hello'},at),async()=>{throw Error('should preserve first job');});release();await until(()=>reads===2);await delay(20);assert.equal(reads,2);assert.equal(stillActive,true);
 let done=false;let unblock;const wait2=new Promise(resolve=>{unblock=resolve;});q.enqueue(room,hint,async(_,active)=>{await wait2;assert.equal(active(),false);done=true;return 'retry';});await delay(10);q.discard(room);unblock();await until(()=>done);q.clear();
});
test('App routes ID-less room frames to history before realtime insertion; membership and session checks remain',()=>{
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 assert.match(app,/if\(group&&roomBroadcastNeedsHistory\(data\)\)\{queueRoomHistoryHint\(data,group\);return;\}/);
 assert.match(app,/if\(roomBroadcastNeedsHistory\(data\)\)\{queueRoomHistoryHint\(data,group,receivedAt\);return;\}/);
 assert.match(app,/fetchRoomChatHistory\(\{username:group.id,chatId,page:1,force:true\}\)/);
 assert.match(app,/if\(!isActive\(\)\|\|!active\(\)\)return 'stop'/);
 assert.match(app,/hasVerifiedGroupMembership\(state.historyByChat\[chatId\],currentUserId\)/);
 assert.match(app,/roomHistoryHints\.discard\(roomName\)/);
});
