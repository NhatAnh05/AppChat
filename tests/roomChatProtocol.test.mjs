import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRoomRequest,makeRoomHistoryRequest,makeRoomMessageRequest,parseJoinRoomResponse,parseLeaveRoomResponse,parseRoomHistoryResponse,parseRoomSendResponse,mapRoomMessage,roomChatId} from '../src/services/roomChatProtocol.ts';
const member={id:1,name:'long'};
const msg={id:101,name:'long',to:'ABC',mes:'Hello room',createAt:'2026-11-02 10:00:00',type:1};
const room={name:'ABC',user:[member],chatMess:[msg]};
test('JOIN_ROOM request matches Excel exactly',()=>assert.deepEqual(makeRoomRequest('JOIN_ROOM',' ABC '),{action:'onchat',data:{event:'JOIN_ROOM',data:{name:'ABC'}}}));
test('OUT_ROOM request matches Excel exactly',()=>assert.deepEqual(makeRoomRequest('OUT_ROOM','ABC'),{action:'onchat',data:{event:'OUT_ROOM',data:{name:'ABC'}}}));
test('GET_ROOM_CHAT_MES page 1 matches chat_API.xlsx',()=>assert.deepEqual(makeRoomHistoryRequest('ABC',1),{action:'onchat',data:{event:'GET_ROOM_CHAT_MES',data:{name:'ABC',page:1}}}));
test('SEND_CHAT room request matches Excel',()=>assert.deepEqual(makeRoomMessageRequest('ABC',' Hello mọi người '),{action:'onchat',data:{event:'SEND_CHAT',data:{type:'room',to:'ABC',mes:'Hello mọi người'}}}));
test('Client refuses blank group message and invalid page',()=>{assert.throws(()=>makeRoomMessageRequest('ABC','  '));assert.throws(()=>makeRoomHistoryRequest('ABC',0));});
test('JOIN_ROOM parses success and missing room error',()=>{assert.deepEqual(parseJoinRoomResponse({event:'JOIN_ROOM',status:'success',data:room}),{status:'success',room});assert.deepEqual(parseJoinRoomResponse({event:'JOIN_ROOM',status:'error',mes:'Room not found'}),{status:'error',message:'Room not found'});});
test('OUT_ROOM parses success, owner error',()=>{assert.deepEqual(parseLeaveRoomResponse({event:'OUT_ROOM',status:'success',data:{mes:'You left the room successfully!'}}),{status:'success'}); assert.match(parseLeaveRoomResponse({event:'OUT_ROOM',status:'error',mes:'room owner'}).message,/owner/);});
test('History validates user members, page data and room id',()=>{const res=parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data:room},'ABC');assert.equal(res.status,'success');assert.equal(res.messages.length,1);assert.equal(res.messages[0].id,'101'); assert.equal(res.messages[0].content,'Hello room'); assert.equal(parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data:room},'OTHER').status,'error');});
test('History returns explicit backend errors',()=>assert.match(parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You not in room'},'ABC').message,/not in room/));
test('Group broadcast is not mistaken for people chat',()=>{ assert.equal(mapRoomMessage({...msg,type:0},'ABC'),null); assert.equal(mapRoomMessage({...msg,to:'DIFFERENT'},'ABC'),null);assert.equal(mapRoomMessage(msg,'ABC').type,1); });
test('Room send accepts matching broadcast only, not unrelated packets',()=>{const packet={event:'SEND_CHAT',status:'success',data:{name:'long',to:'ABC',mes:'Hello room',type:1}};assert.equal(parseRoomSendResponse(packet,'ABC','Hello room').status,'success');assert.equal(parseRoomSendResponse(packet,'ABC','Another'),null);assert.equal(parseRoomSendResponse({...packet,data:{...packet.data,type:0}},'ABC','Hello room'),null);});
test('Malformed data and unrelated events cannot spoof confirmations',()=>{assert.equal(parseJoinRoomResponse({event:'LOGIN',status:'success'}),null);assert.equal(parseRoomHistoryResponse('garbage','ABC'),null);assert.equal(parseRoomSendResponse({event:'SEND_CHAT',status:'success',data:{}},'ABC','Hello room'),null);});

test('Group local message key is namespaced without changing server room name',()=>{
  assert.equal(roomChatId('ABC'),'room:ABC');
  assert.equal(mapRoomMessage(msg,'ABC').chatId,'room:ABC');
  assert.equal(makeRoomMessageRequest('ABC','hello').data.data.to,'ABC');
});

// Shape observed on the real server; values here are synthetic test data.
const liveRoom={id:501,name:'Ăn Uống',own:'owner',createTime:'2026-11-22 22:17:32.0',
  chatData:[{id:19250,name:'owner',type:1,to:'Ăn Uống',mes:'hello',createAt:'2026-12-05 16:56:59'}],
  userList:[{id:606,name:'owner'},{id:463,name:'member'}]};
const parseLive=data=>parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data},'Ăn Uống');
test('Observed API: chatData/userList normalize to messages and room.user',()=>{
 const result=parseLive(liveRoom);assert.equal(result.status,'success');
 assert.deepEqual(result.room.user,liveRoom.userList);assert.deepEqual(result.room.chatMess,liveRoom.chatData);
 assert.equal(result.messages[0].id,'19250');assert.equal(result.messages[0].chatId,'room:Ăn Uống');
 assert.equal(result.messages[0].content,'hello');assert.equal(result.messages[0].createdAt,'2026-12-05 16:56:59');assert.equal(result.membersError,undefined);
});
test('Observed API: empty chatData is valid, absent chatData preserves only verified roster',()=>{
 assert.deepEqual(parseLive({...liveRoom,chatData:[]}).messages,[]);
 const {chatData:rows,...rest}=liveRoom;assert.ok(rows.length);
 const result=parseLive(rest);assert.equal(result.status,'error');assert.equal(result.rowsShape,'room-history-rows-missing');assert.deepEqual(result.members,liveRoom.userList);
});
test('Observed API: conflicting history aliases and cross-room rows are rejected',()=>{
 assert.equal(parseLive({...liveRoom,chatMess:[]}).diagnostic,'room-history-data');
 assert.equal(parseLive({...liveRoom,name:'Other'}).diagnostic,'room-history-name');
 assert.equal(parseLive({...liveRoom,chatData:[{...liveRoom.chatData[0],to:'Other'}]}).diagnostic,'room-history-row-scope');
});
test('Observed API: nested room aliases work and conflicting roster does not invalidate valid history',()=>{
 const nested=parseLive({room:{name:liveRoom.name},chatData:liveRoom.chatData,userList:liveRoom.userList});
 assert.equal(nested.status,'success');assert.deepEqual(nested.room.user,liveRoom.userList);
 const conflict=parseLive({...liveRoom,user:[{id:3,name:'another'}]});
 assert.equal(conflict.status,'success');assert.equal(conflict.room.user,undefined);assert.ok(conflict.membersError);
});
test('Observed API: malformed roster cannot create members; malformed chatData cannot load an empty page',()=>{
 const invalid=parseLive({...liveRoom,userList:[{id:1,name:'one'},{id:1,name:'two'}]});
 assert.equal(invalid.status,'success');assert.equal(invalid.room.user,undefined);
 assert.equal(parseLive({...liveRoom,chatData:null}).rowsShape,'room-history-rows-null');
});
