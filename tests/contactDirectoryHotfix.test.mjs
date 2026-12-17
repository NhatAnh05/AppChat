import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {personalContactEntries,isSavedContact} from '../src/services/personalDirectory.ts';
const user='TuanAnh',peer='TuyetMinh';
const entry=(id,patch={})=>({id,name:id,initials:id.slice(0,2),color:'#123456',...patch});
const message=(patch={})=>({id:'21',chatId:peer,senderId:peer,recipientId:user,type:0,content:'Xin chào',createdAt:'2026-12-17T10:00:00Z',...patch});
test('Directory: no manually saved contacts still shows verified conversations and existing presence',()=>{
 const e=entry(peer,{online:true,onlineCheckedAt:123});
 assert.deepEqual(personalContactEntries([e],[message()],user,[]),[e]);
});
test('Directory: reconstruct missing Redux entries from valid messages and explicit saves',()=>{
 const rows=personalContactEntries([],[message(),message({id:'22',chatId:'tuyetminh',senderId:'tuyetminh'})],user,['TUYETMINH','Tien','tien',user]);
 assert.deepEqual(rows.map(x=>x.id),[peer,'Tien']);assert.ok(rows.every(x=>x.online===undefined));
 assert.deepEqual(rows.filter(x=>isSavedContact(x.id,['tien'])).map(x=>x.id),['Tien']);
});
test('Directory: exclude directory-only candidates, self, other accounts, rooms and invalid messages',()=>{
 const invalid=[message({recipientId:'Other'}),message({type:1}),message({id:'local:1'}),message({sendStatus:'failed'}),message({sendStatus:'pending'}),message({sendStatus:'unconfirmed'}),message({backupOriginalId:'21'}),message({content:'__appchat_ctrl:block__'}),message({chatId:user,senderId:user,recipientId:user})];
 assert.deepEqual(personalContactEntries([entry(peer),entry(user),entry('Other')],invalid,user,[]),[]);
 assert.deepEqual(personalContactEntries([entry(peer)],[message()],'Other',[]),[]);
 assert.deepEqual(personalContactEntries([entry(peer)],[message()],'',[peer]),[]);
});
test('Directory: canonical contact spelling and metadata retained; duplicate saved and message rows do not duplicate',()=>{
 const e=entry('TUYETMINH',{online:false,onlineCheckedAt:456});
 assert.deepEqual(personalContactEntries([e,entry(peer)],[message(),message({id:'22'})],user,['tuyetminh']),[e]);
});
test('Directory: all view uses the shared verified projection, saved filter stays separate, loading is explicit',()=>{
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/components/ContactDirectory.tsx',import.meta.url),'utf8');
 assert.match(app,/personalContacts=useMemo\(\(\)=>personalContactEntries/);
 assert.match(app,/personalContacts\.map\(contact=>mapContactToChat/);
 assert.match(app,/personalContacts=\{personalContacts\}/);
 assert.match(ui,/const friends = personalContacts/);
 assert.match(ui,/filter === "saved" && isSavedContact/);
 assert.match(ui,/Đang đồng bộ danh bạ/);
});
test('Directory: reconnect backfill limit is scoped to a chat rather than contact error',()=>{
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 const chat=readFileSync(new URL('../src/components/ChatWindow.tsx',import.meta.url),'utf8');
 assert.match(app,/setHistorySyncWarnings\(old=>\(\{\.\.\.old,\[target\.chatId\]/);
 assert.doesNotMatch(app,/setContactsError\([^\n]*10 trang/);
 assert.match(app,/historySyncWarning=\{currentChat\?historySyncWarnings\[currentChat\.id\]:undefined\}/);
 assert.match(chat,/historySyncWarning&&\(chat\.kind!==\'group\'\|\|selfVerified\)/);
});
