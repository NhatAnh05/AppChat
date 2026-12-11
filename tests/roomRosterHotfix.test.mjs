import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoomHistoryResponse,describeRoomHistoryShape} from '../src/services/roomChatProtocol.ts';
import {historyResponseMatches} from '../src/services/chatHistoryTransport.ts';
import {observedRoomSenders} from '../src/services/roomRoster.ts';
import reducer,{fetchRoomChatHistory} from '../src/features/messages/messagesSlice.ts';
const name='Ăn Uống',chatId=`room:${name}`;
const user=[{id:1,name:'Alice'},{id:2,name:'Bob'}];
const row={id:42,name:'Alice',to:name,mes:'hi',type:1,createAt:'2026-12-05 10:00:00'};
const frame=data=>({event:'CHAT_PEOPLE_GET_MES',status:'success',data});
const parse=data=>parseRoomHistoryResponse(frame(data),name);
test('Room envelope preserves sibling messages and verifies the exact room',()=>{
 const packet=frame({room:{name,members:user},data:{chatMes:[row]}});
 assert.equal(historyResponseMatches(packet,'room',name,'me'),true);
 assert.equal(historyResponseMatches(packet,'room','other','me'),false);
 const result=parseRoomHistoryResponse(packet,name);
 assert.equal(result.status,'success');assert.deepEqual(result.room.user,user);assert.equal(result.messages[0].id,'42');
 assert.equal(parse({name,room:{name:'other',members:user},messages:[row]}).status,'error');
 assert.equal(parse({room:{name,members:user},history:[{...row,to:'other'}]}).diagnostic,'room-history-row-scope');
});
test('Roster aliases are validated independently; missing rows remain an error',()=>{
 for(const key of ['users','members']){const result=parse({name,[key]:user});assert.deepEqual(result.members,user);assert.equal(result.rowsShape,'room-history-rows-missing');}
 assert.deepEqual(parse({name,user:[...user,user[0]],chatMess:[]}).room.user,user);
 assert.equal(parse({name,user:[...user,{id:1,name:'different'}],chatMess:[]}).room.user,undefined);
 assert.equal(parse({name,user,members:user,chatMess:[]}).room.user,undefined);
 assert.match(describeRoomHistoryShape({room:{name,users:user},chatMes:[row]}),/room\(name:string,users:array/);
});
test('Observed senders exclude local attempts, backups, other rooms and verified roster',()=>{
 const base={id:'42',chatId,type:1,senderId:'Alice',recipientId:name,content:'hi',createdAt:'2026-12-05T10:00:00Z'};
 const rows=[base,{...base,id:'43',senderId:'alice'},{...base,id:'live:1',senderId:'Bob'},{...base,id:'local:1',senderId:'Fake'},{...base,id:'unverified:backup:1',senderId:'Fake2'},{...base,id:'44',senderId:'Fake3',chatId:'room:other'},{...base,id:'45',senderId:'Fake4',recipientId:'other'},{...base,id:'46',senderId:'me'}];
 assert.deepEqual(observedRoomSenders(rows,chatId,'me',[]),['alice','Bob']);
 assert.deepEqual(observedRoomSenders(rows,chatId,'me',[{id:1,name:'Alice'}]),['Bob']);
});
test('History rejection does not report a technical chatMess error as roster error',()=>{
 const args={chatId,username:name,page:1};let state=reducer(undefined,fetchRoomChatHistory.pending('req',args));
 state=reducer(state,fetchRoomChatHistory.rejected(null,'req',args,{message:'chatMess missing'}));
 assert.equal(state.historyByChat[chatId].error,'chatMess missing');
 assert.doesNotMatch(state.historyByChat[chatId].roomMembersError,/chatMess/);assert.equal(state.historyByChat[chatId].roomMembers,undefined);
 assert.deepEqual(state.historyByChat[chatId].loadedPages,[]);
});
test('Duplicated nested roster does not discard a valid history page',()=>{
 const result=parse({name,user,room:{name,user:[{id:9,name:'Other'}]},chatMess:[row]});
 assert.equal(result.status,'success');assert.equal(result.messages[0].id,'42');assert.equal(result.room.user,undefined);
});
