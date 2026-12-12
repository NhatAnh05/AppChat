import test from 'node:test';
import assert from 'node:assert/strict';
import { displayRoomRoster } from '../src/services/roomRoster.ts';
import { groupDisplayName, readGroupAliases, updateGroupAlias } from '../src/services/groupLocalPreferences.ts';
import { makeRoomInviteCode, decodeRoomInviteCode } from '../src/services/groupInvitation.ts';
import { parseRoomHistoryResponse, makeRoomHistoryRequest } from '../src/services/roomChatProtocol.ts';
import { MAX_MEDIA_ATTACHMENTS, makeMediaMessage, parseMediaMessage } from '../src/services/mediaMessages.ts';
import { encodeMediaCollection } from '../src/services/mediaMessage.ts';
import { albumRows } from '../src/services/albumLayout.ts';
import { readFileSync } from 'node:fs';

test('Missing owner/current user in live userList is supplemented without fabricated IDs',()=>{
 const result=parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data:{name:'Room',own:'Alice',userList:[{id:2,name:'Bob'}],chatData:[]}},'Room');
 assert.equal(result.status,'success');
 const roster=displayRoomRoster(result.room.user,'alice',true,result.room.reportedOwner);
 assert.deepEqual(roster.map(m=>[m.name,m.isSelf,m.isOwner,m.source,m.id]),[['Alice',true,true,'owner',undefined],['Bob',false,false,'roster',2]]);
 assert.equal(result.room.user.length,1);
});
test('Roster supplements confirmed self only, deduplicates case and includes all server members',()=>{
 const roster=[{id:1,name:'Alice'},{id:2,name:'Bob'}];
 assert.equal(displayRoomRoster(roster,'ALICE',true,'alice').length,2);
 assert.equal(displayRoomRoster(roster,'Charlie',false).length,2);
 assert.equal(displayRoomRoster(roster,'Charlie',true).length,3);
 assert.equal(displayRoomRoster([], 'Charlie',false).length,0);
 const many=Array.from({length:25},(_,i)=>({id:i,name:`User${i}`}));
 assert.equal(displayRoomRoster(many,'User0',true,'User1').length,25);
});
test('Local alias persists per account without changing server name, code or history route',()=>{
 const memory=new Map();const previous=globalThis.localStorage;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)}});
 try {
  const room='Ăn Uống';const alias=updateGroupAlias('Alice',readGroupAliases('Alice'),room,'  Đi chơi  ');
  assert.equal(groupDisplayName(alias,room),'Đi chơi');
  assert.equal(groupDisplayName(readGroupAliases('alice'),room),'Đi chơi');
  assert.equal(groupDisplayName(readGroupAliases('Bob'),room),room);
  assert.equal(makeRoomHistoryRequest(room,1).data.data.name,room);
  assert.equal(decodeRoomInviteCode(makeRoomInviteCode(room)),room);
  assert.throws(()=>updateGroupAlias('Alice',alias,room,'   '));
  assert.throws(()=>updateGroupAlias('Alice',alias,room,'x'.repeat(81)));
  assert.equal(groupDisplayName(updateGroupAlias('Alice',alias,room,room),room),room);
  assert.equal(groupDisplayName(readGroupAliases('Alice'),'constructor'),'constructor');
 }finally{Object.defineProperty(globalThis,'localStorage',{configurable:true,value:previous});}
});
test('20 media items round-trip in order, 21 rejected; all album cells rendered',()=>{
 const items=Array.from({length:20},(_,i)=>({kind:i%2?'gif':'image',url:`https://example.com/${i}.${i%2?'gif':'jpg'}`,name:`${i}`,size:100}));
 assert.equal(MAX_MEDIA_ATTACHMENTS,20);
 const encoded=encodeMediaCollection(items);assert.deepEqual(parseMediaMessage(encoded).items,items);
 assert.deepEqual(albumRows(items.map(i=>i.kind)).flat(),Array.from({length:20},(_,i)=>i));
 assert.throws(()=>makeMediaMessage([...items,items[0]]));
 const input=readFileSync(new URL('../src/components/MessageInput.tsx',import.meta.url),'utf8');
 assert.match(input,/files.length > MAX_MEDIA_ATTACHMENTS/);
});

test('Common membership proof includes own, preserves names and rejects unconfirmed responses',async()=>{
 const {confirmedRoomMemberNames}=await import('../src/services/roomRoster.ts');
 const roster=[{id:2,name:'TuyetMinh'}];
 assert.deepEqual(confirmedRoomMemberNames(roster,'TuanAnh',true),['TuyetMinh','TuanAnh']);
 assert.deepEqual(confirmedRoomMemberNames(roster,'tuyetminh',true),['TuyetMinh']);
 assert.deepEqual(confirmedRoomMemberNames(roster,'TuanAnh',false),[]);
 assert.deepEqual(roster,[{id:2,name:'TuyetMinh'}]);
});
