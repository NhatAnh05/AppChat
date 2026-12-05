import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyPreferences, readPreferences, savePreferences, updatePreferences, isHidden, isPinned, restoreHidden, hiddenCount, emptyFilters, filterMessages, sendStatusLabel} from '../src/services/p4MessageTools.ts';
import {emptyUnreadLedger, markChatUnread, markChatRead, isManuallyUnread, getChatUnread, reconcileUnreadMessages, readUnreadLedger, saveUnreadLedger} from '../src/services/unreadNotifications.ts';
import {makeReaction} from '../src/services/messageInteractions.ts';
const msg=(id,content='Xin chào',overrides={})=>({id,chatId:'room:team',senderId:'TuanAnh',content,createdAt:'2026-12-05T17:01:00Z',...overrides});
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
test('P4 pin is local, toggled, isolated by conversation and ID',()=>{
 const a=msg('1'), b=msg('1','other',{chatId:'bob'});let p=updatePreferences(emptyPreferences(),a,'pin');
 assert.equal(isPinned(a,p),true);assert.equal(isPinned(b,p),false);assert.equal(isPinned(a,updatePreferences(p,a,'pin')),false);
});
test('P4 hide unpins only the selected stable message; linked optimistic row also hidden',()=>{
 const a=msg('1'), b=msg('2');let p=updatePreferences(updatePreferences(emptyPreferences(),a,'pin'),b,'pin');p=updatePreferences(p,a,'hide');
 assert.equal(isHidden(a,p),true);assert.equal(isPinned(a,p),false);assert.equal(isPinned(b,p),true);
 assert.equal(isHidden(msg('local:x','Xin chào',{historyMatchId:'1'}),p),true);
 assert.equal(isHidden(msg('1','Xin chào',{chatId:'other'}),p),false);
});
test('P4 restore hidden only within requested conversation',()=>{
 let p=updatePreferences(updatePreferences(emptyPreferences(),msg('1'),'hide'),msg('1','other',{chatId:'bob'}),'hide');
 assert.equal(hiddenCount(p,'room:team'),1);p=restoreHidden(p,'room:team');assert.equal(hiddenCount(p,'room:team'),0);assert.equal(hiddenCount(p,'bob'),1);
});
test('P4 preferences reject provisional and unverified messages',()=>{
 for(const id of ['local:1','ack:1','live:1','unverified:backup:1'])for(const action of ['hide','pin'])assert.throws(()=>updatePreferences(emptyPreferences(),msg(id),action));
});
test('P4 storage roundtrip isolates accounts and persists no message content',()=>{
 const s=storage();let p=updatePreferences(emptyPreferences(),msg('1','secret'),'hide');savePreferences('Alice',p,s);
 assert.deepEqual(readPreferences('Alice',s),p);assert.deepEqual(readPreferences('Bob',s),emptyPreferences());assert.equal(JSON.stringify(p).includes('secret'),false);
 assert.throws(()=>savePreferences('Alice',p,{setItem(){throw Error('quota')}}));
});
test('P4 advanced filter combines text, sender, and Vietnamese calendar date',()=>{
 const data=[msg('1','Xin chào'),msg('2','Xin chào',{createdAt:'2026-12-05T16:59:59Z'}),msg('3','Xin chào',{senderId:'Other'}),msg('4','Khác')];
 assert.deepEqual(filterMessages(data,'xin chao',{...emptyFilters(),sender:'tuananh',from:'2026-12-06',to:'2026-12-06'}).map(x=>x.id),['1']);
 assert.deepEqual(filterMessages(data,'',{...emptyFilters(),from:'2026-12-07',to:'2026-12-06'}),[]);
});
test('P4 media filter includes GIF with images, excludes reactions and text',()=>{
 const data=[msg('1','https://files.example/a.png'),msg('2','https://files.example/b.gif'),msg('3','https://files.example/a.pdf'),msg('4'),msg('5',makeReaction('1','❤️'))];
 assert.deepEqual(filterMessages(data,'',{...emptyFilters(),kind:'image'}).map(x=>x.id),['1','2']);
 assert.deepEqual(filterMessages(data,'',{...emptyFilters(),kind:'file'}).map(x=>x.id),['3']);
 assert.deepEqual(filterMessages(data,'',{...emptyFilters(),kind:'text'}).map(x=>x.id),['4']);
});
test('P4 manually unread is independent of actual unread count and survives history reconcile',()=>{
 let l=markChatUnread(emptyUnreadLedger(),'room:Team');assert.equal(isManuallyUnread(l,'room:team'),true);assert.equal(getChatUnread(l,'room:team'),0);
 l=reconcileUnreadMessages(l,[msg('1')],'TuanAnh',['room:team'],true,null,true);assert.equal(isManuallyUnread(l,'room:team'),true);
 const s=storage();saveUnreadLedger('Alice',l,s);assert.equal(isManuallyUnread(readUnreadLedger('Alice',s),'room:team'),true);assert.equal(isManuallyUnread(readUnreadLedger('Bob',s),'room:team'),false);
 assert.equal(isManuallyUnread(markChatRead(l,'room:team'),'room:team'),false);
});
test('P4 status never equates server history or ACK with recipient delivery/read',()=>{
 assert.equal(sendStatusLabel(msg('1','x',{historyPage:1})),'Có trong lịch sử máy chủ');
 assert.equal(sendStatusLabel(msg('ack:x','x',{sendStatus:'confirmed'})),'Máy chủ đã xác nhận');
 assert.match(sendStatusLabel(msg('1','x',{sendStatus:'unconfirmed',historyMatchId:'1'})),/chưa có ACK/);
 assert.equal(sendStatusLabel(msg('local:x','x',{sendStatus:'pending'})),'Đang gửi…');
 assert.equal(sendStatusLabel(msg('local:x','x',{sendStatus:'failed'})),'Gửi thất bại');
 assert.equal(sendStatusLabel(msg('unverified:backup:1','x')),undefined);
});
