import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRoomInviteCode,decodeRoomInviteCode,makeRoomInviteLink,resolveRoomJoinInput,makeRoomInviteMessage,parseRoomInviteMessage,eligibleInviteFriends} from '../src/services/groupInvitation.ts';
import {describeRoomHistoryShape,parseRoomHistoryResponse,makeRoomRequest} from '../src/services/roomChatProtocol.ts';
const name='Ăn Uống';
const row={id:42,name:'Alice',to:name,type:1,mes:'secret text',createAt:'2026-12-05 10:00:00'};
const parse=data=>parseRoomHistoryResponse({event:'CHAT_PEOPLE_GET_MES',status:'success',data},name);
test('Invite code round-trips exact Vietnamese room name and JOIN_ROOM receives name, not code',()=>{
 const code=makeRoomInviteCode(name);
 assert.match(code,/^LYRA-ROOM-[A-Za-z0-9_-]+$/);
 assert.equal(decodeRoomInviteCode(code),name);
 assert.equal(resolveRoomJoinInput(name),name);
 assert.equal(makeRoomRequest('JOIN_ROOM',resolveRoomJoinInput(code)).data.data.name,name);
});
test('Invite link opens chat with code and can be pasted from a different host without navigating there',()=>{
 const link=makeRoomInviteLink(name,'https://example.test');
 assert.equal(new URL(link).pathname,'/chat');assert.equal(resolveRoomJoinInput(link),name);
 for(const value of ['LYRA-ROOM-!', 'LYRA-ROOM-', 'https://example.test/chat?invite=bad','https://example.test/else?invite='+makeRoomInviteCode(name),'https://example.test/chat?invite='+makeRoomInviteCode(name)+'&invite='+makeRoomInviteCode('other')])assert.throws(()=>resolveRoomJoinInput(value));
});
test('Invitation uses plain SEND_CHAT content with safe parsed card and no arbitrary links',()=>{
 const text=makeRoomInviteMessage(name);
 assert.equal(parseRoomInviteMessage(text).name,name);
 assert.equal(parseRoomInviteMessage(text+'\nhttps://evil.test'),null);
 assert.equal(parseRoomInviteMessage('https://evil.test'),null);
});
test('Friend selection excludes self, known members and duplicate ids',()=>{
 const friends=['Alice','alice','Bob','SELF','C'].map(id=>({id,name:id}));
 assert.deepEqual(eligibleInviteFriends(friends,'self',[{name:'bob'}]).map(f=>f.id),['Alice','C']);
});
test('Explicit alternate message fields and nested room data are supported with full row validation',()=>{
 for(const key of ['chatMess','chatMessages','chatMessage','chat_mess','messages']){
  const result=parse({name,[key]:[row]});assert.equal(result.status,'success');assert.equal(result.messages[0].id,'42');
 }
 const nested=parse({name,data:{user:[{id:1,name:'Alice'}],chatMess:[row]}});assert.equal(nested.messages[0].id,'42');assert.equal(nested.room.user.length,1);
 assert.equal(parse({name,messages:[{...row,to:'Other'}]}).diagnostic,'room-history-row-scope');
 assert.equal(parse({name,data:{name:'Other',chatMess:[row]}}).diagnostic,'room-history-data');
 assert.equal(parse({name,chatMess:[],messages:[row]}).diagnostic,'room-history-data');
 assert.equal(parse({name}).rowsShape,'room-history-rows-missing');
});
test('Structural diagnostics reveal only fixed keys and types, not values or unknown keys',()=>{
 const result=describeRoomHistoryShape({name:'secret group',user:[{name:'secret user'}],data:{messages:[row],secretToken:'sensitive'},privateKey:'private'});
 assert.match(result,/name:string/);assert.match(result,/messages:array/);assert.match(result,/other:1/);
 assert.doesNotMatch(result,/secret|private|sensitive|Alice/);
});
test('Verified membership snapshot preserves roster and rows without marking a page loaded',async()=>{
 const {default:reducer,seedRoomSnapshot,fetchRoomChatHistory}=await import('../src/features/messages/messagesSlice.ts');
 const parsed=parse({name,user:[{id:1,name:'Alice'}],chatMess:[row]});
 const chatId='room:'+name;
 let state=reducer(undefined,seedRoomSnapshot({chatId,members:parsed.room.user,messages:parsed.messages}));
 assert.equal(state.messages[0].id,'42');assert.deepEqual(state.historyByChat[chatId].loadedPages,[]);
 const args={chatId,username:name,page:1};state=reducer(state,fetchRoomChatHistory.pending('req',args));
 state=reducer(state,fetchRoomChatHistory.rejected(null,'req',args,{message:'missing'}));
 assert.equal(state.messages[0].id,'42');assert.equal(state.historyByChat[chatId].roomMembers[0].name,'Alice');assert.deepEqual(state.historyByChat[chatId].loadedPages,[]);
});
