import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleConversationId,conversationIsFocused} from '../src/services/chatReadVisibility.ts';
import {emptyUnreadLedger,recordIncomingMessage,reconcileUnreadMessages,getChatUnread,markChatRead} from '../src/services/unreadNotifications.ts';
import {mergeChatHistory,historyDisplayMessages} from '../src/services/chatHistoryReconciliation.ts';
import {compareMessageDisplay,messageDisplayId} from '../src/services/messageDisplayOrder.ts';
import {resolveLocalMediaUrl} from '../src/services/mediaProtocol.ts';
const msg=(id,extra={})=>({id,chatId:'bob',senderId:'bob',recipientId:'alice',content:'same',createdAt:'2026-12-12T10:00:00.000Z',type:0,...extra});
test('Unread: notifications/settings/archive/calls/folders/contacts and overlays cannot mark selected chat read',()=>{
 for(const section of ['Cài đặt','Thông báo','Lưu trữ','Cuộc gọi','Thư mục','Danh bạ'])assert.equal(visibleConversationId(section,'bob',false,false),null);
 for(const section of ['Tin nhắn','Nhóm','Yêu thích'])assert.equal(visibleConversationId(section,'bob',false,false),'bob');
 for(const flags of [[true,false,false],[false,true,false],[false,false,true]])assert.equal(visibleConversationId('Tin nhắn','bob',...flags),null);
 assert.equal(conversationIsFocused('hidden',true),false);assert.equal(conversationIsFocused('visible',false),false);
 let ledger=recordIncomingMessage(emptyUnreadLedger(),msg('1'),'alice',visibleConversationId('Tin nhắn','bob',true,false),true);
 assert.equal(getChatUnread(ledger,'bob'),1);
 ledger=reconcileUnreadMessages(ledger,[msg('1')],'alice',['bob'],true,null,true);assert.equal(getChatUnread(ledger,'bob'),1);
 assert.equal(getChatUnread(markChatRead(ledger,'bob'),'bob'),0);
});
test('History: immutable display order and identity survive ACK and history refresh',()=>{
 const ack=msg('ack:one',{displayId:'local:one',orderAt:'2026-12-12T10:00:02Z',sendStatus:'confirmed',knownServerIds:[]});
 const saved=msg('42');
 const result=mergeChatHistory([ack],[saved]);assert.equal(result.length,1);assert.equal(messageDisplayId(result[0]),'local:one');assert.equal(result[0].orderAt,ack.orderAt);
 const refreshed=mergeChatHistory(result,[{...saved,createdAt:'2026-12-12T10:01:00Z'}]);assert.equal(messageDisplayId(refreshed[0]),'local:one');assert.equal(refreshed[0].orderAt,ack.orderAt);
 const other=msg('99',{createdAt:'2026-12-12T10:00:03Z'});assert.deepEqual([other,refreshed[0]].sort(compareMessageDisplay).map(m=>m.id),['42','99']);
});
test('History: linked unconfirmed row keeps local UI identity, never manufactures ACK',()=>{
 const pending=msg('local:one',{sendStatus:'unconfirmed',knownServerIds:[],orderAt:'2026-12-12T10:00:01Z'});
 const merged=mergeChatHistory([pending],[msg('100')]);const shown=historyDisplayMessages(merged);
 assert.equal(shown.length,1);assert.equal(shown[0].id,'100');assert.equal(shown[0].sendStatus,'unconfirmed');assert.equal(messageDisplayId(shown[0]),pending.id);assert.equal(shown[0].orderAt,pending.orderAt);
});
test('History: same text repeated with distinct IDs is preserved and sorting is deterministic',()=>{
 const one=msg('1'),two=msg('2');assert.equal(mergeChatHistory([one],[two]).length,2);
 assert.deepEqual([two,one].sort(compareMessageDisplay),[one,two]);
});
test('Media: local capability only rebases within the same loopback port and when explicitly enabled',()=>{
 const suffix='/api/media/local/files/YWJj/12345678-abcd-1234-9876-1234567890ab.png?cap='+'a'.repeat(64);
 const source='http://localhost:5173'+suffix;
 assert.equal(resolveLocalMediaUrl(source,'http://127.0.0.1:5173',true),'http://127.0.0.1:5173'+suffix);
 assert.equal(resolveLocalMediaUrl(source,'http://127.0.0.1:5174',true),source);
 assert.equal(resolveLocalMediaUrl(source,'http://127.0.0.1:5173',false),source);
});
