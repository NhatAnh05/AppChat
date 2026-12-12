import test from 'node:test';
import assert from 'node:assert/strict';
import {directoryCandidates,hasDirectConversation,isDirectConversationMessage,isVerifiedRoomMember,readSavedContacts,saveSavedContacts} from '../src/services/personalDirectory.ts';
const user='TuanAnh',peer='TuyetMinh';
const message=(patch={})=>({id:'21',chatId:peer,senderId:peer,recipientId:user,type:0,content:'Xin chào',createdAt:'2026-12-12T10:00:00Z',...patch});
const member=name=>({id:1,name});
test('Directory candidates exclude own account and deduplicate within type, not by name alone',()=>{
 const rows=[{name:user,type:0,actionTime:''},{name:'nhóm mmm',type:1,actionTime:'1'},{name:'NHÓM MMM',type:1,actionTime:'2'},{name:'nhóm mmm',type:0,actionTime:''}];
 assert.deepEqual(directoryCandidates(rows,[{name:peer,type:0,actionTime:''}],user).map(x=>[x.name,x.type]),[['nhóm mmm',1],['nhóm mmm',0],[peer,0]]);
});
test('Foreign room and historical senders do not establish membership; owner is valid without roster entry',()=>{
 assert.equal(isVerifiedRoomMember(user,[member(peer)],'Khoi60',true),false);
 assert.equal(isVerifiedRoomMember(user,[member(peer)],user,true),true);
 assert.equal(isVerifiedRoomMember(user,[member('tuananh')],undefined,true),true);
 assert.equal(isVerifiedRoomMember(user,[member(user)],user,false),false);
 assert.equal(isVerifiedRoomMember(user,undefined,undefined,true),false);
});
test('Personal history requires both exact participants and correct conversation type',()=>{
 assert.equal(hasDirectConversation([message()],user,peer),true);
 assert.equal(hasDirectConversation([message({senderId:user,recipientId:peer})],user,peer),true);
 for(const row of [message({recipientId:'someone'}),message({senderId:'someone'}),message({chatId:'other'}),message({type:1}),message({senderId:user,recipientId:user})])assert.equal(isDirectConversationMessage(row,user,peer),false);
 assert.equal(hasDirectConversation([],user,peer),false);
 assert.equal(isDirectConversationMessage(message({chatId:user,senderId:user,recipientId:user}),user,user),false);
});
test('Control packets, failed sends and local backup rows cannot create conversations',()=>{
 for(const row of [message({content:'__appchat_ctrl:block__'}),message({id:'local:1'}),message({id:'unverified:backup:1'}),message({backupOriginalId:'123'}),message({sendStatus:'pending'}),message({sendStatus:'failed'}),message({sendStatus:'unconfirmed'})])assert.equal(isDirectConversationMessage(row,user,peer),false);
});
test('Explicitly saved contacts are isolated by account, exclude self and deduplicate',()=>{
 const map=new Map();globalThis.localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 saveSavedContacts(user,[peer,'tuyetminh',user]);
 assert.equal(readSavedContacts(user).length,1);assert.deepEqual(readSavedContacts('Khoi60'),[]);
 delete globalThis.localStorage;
});
