import test from 'node:test';
import assert from 'node:assert/strict';
import {stampMediaTransmission,mediaTransmissionId,sameMediaTransmission} from '../src/services/mediaTransmission.ts';
import {makeMediaMessage,parseMediaMessage} from '../src/services/mediaMessages.ts';
import {makeReply,parseInteraction} from '../src/services/messageInteractions.ts';
import {mergeChatHistory,historyDisplayMessages} from '../src/services/chatHistoryReconciliation.ts';
import {realtimeMessageId} from '../src/services/serverMessage.ts';
import {emptyUnreadLedger,recordIncomingMessage,getChatUnread} from '../src/services/unreadNotifications.ts';
import {verifiedGroupNames,hasVerifiedGroupMembership} from '../src/services/groupMembershipEvents.ts';
import reducer,{seedRoomSnapshot,invalidateRoomMembership} from '../src/features/messages/messagesSlice.ts';
const old=makeMediaMessage([{kind:'image',url:'https://res.cloudinary.com/demo/image/upload/v123/unique.jpg',name:'photo.jpg'}]);
const payload=stampMediaTransmission(old);
const msg=(id,content=payload,createdAt='2026-12-13T14:19:00Z',patch={})=>({id,chatId:'room:ABC',senderId:'TuanAnh',recipientId:'ABC',type:1,content,createdAt,...patch});
test('New media send embeds a fresh ID without breaking the existing decoder, including replies',()=>{
 assert.ok(mediaTransmissionId(payload));assert.notEqual(mediaTransmissionId(payload),mediaTransmissionId(stampMediaTransmission(payload)));assert.deepEqual(parseMediaMessage(payload),parseMediaMessage(old));
 const reply=stampMediaTransmission(makeReply(old,{id:'3',sender:'TuyetMinh',excerpt:'ok'}));assert.ok(mediaTransmissionId(reply));assert.equal(parseInteraction(reply).reply.id,'3');assert.equal(stampMediaTransmission('hihi'),'hihi');
});
test('ID-less media WebSocket replays retain identity even with missing or changed time',()=>{
 const wire={name:'TuanAnh',to:'ABC',type:1,mes:payload};assert.equal(realtimeMessageId(wire),realtimeMessageId({...wire,createAt:'2026-12-13T14:19:45Z'}));
});
test('One upload: provisional echo and history reconcile even with clock skew and different IDs',()=>{
 const live=msg('live:1',payload,'2026-12-13T14:18:00Z');const history=msg('71',payload,'2026-12-13T14:19:00Z',{historyPage:1});
 assert.equal(mergeChatHistory([live],[history]).length,1);assert.equal(mergeChatHistory([history],[live]).length,1);
 assert.equal(mergeChatHistory(mergeChatHistory([live],[history]),[msg('live:2')]).length,1);
});
test('Same stamped send with two persistent IDs displays one row; deliberate resend remains distinct',()=>{
 const h=msg('71',payload,undefined,{historyPage:1});assert.equal(mergeChatHistory([msg('70')],[h]).length,1);assert.equal(mergeChatHistory([h],[msg('72',stampMediaTransmission(payload))]).length,2);
 assert.equal(sameMediaTransmission(h,{...h,senderId:'Other'}),false);assert.equal(sameMediaTransmission(h,{...h,chatId:'room:Other'}),false);
});
test('Old Cloudinary live and saved rows reconcile with 10 second delay, but stored distinct IDs survive',()=>{
 const h=msg('71',old);const live=msg('live:old',old,'2026-12-13T14:19:10Z');assert.equal(mergeChatHistory([h],[live]).length,1);assert.equal(mergeChatHistory([live],[h]).length,1);
 assert.equal(mergeChatHistory([h],[msg('72',old)]).length,2);
});
test('Media pending and history display one bubble without falsely reporting ACK',()=>{
 const local=msg('local:1',payload,'2026-12-13T14:18:00Z',{sendStatus:'pending',knownServerIds:[]});const history=msg('71');
 const state=mergeChatHistory([local],[history]);assert.equal(historyDisplayMessages(state).length,1);assert.equal(historyDisplayMessages(state)[0].sendStatus,'pending');
 const uncertain=mergeChatHistory(state.map(m=>m.id===local.id?{...m,sendStatus:'unconfirmed'}:m),[]);assert.equal(historyDisplayMessages(uncertain)[0].sendStatus,'unconfirmed');
});
test('One stamped media event increments unread only once across IDs',()=>{
 let ledger=recordIncomingMessage(emptyUnreadLedger(),msg('live:1'),'TuyetMinh',null,false);ledger=recordIncomingMessage(ledger,msg('71'),'TuyetMinh',null,false);assert.equal(getChatUnread(ledger,'room:ABC'),1);
 ledger=recordIncomingMessage(ledger,msg('72',stampMediaTransmission(payload)),'TuyetMinh',null,false);assert.equal(getChatUnread(ledger,'room:ABC'),2);
});
test('Invalidated roster removes verified membership until a new positive snapshot',()=>{
 const chatId='room:ABC';let state=reducer(undefined,seedRoomSnapshot({chatId,owner:'TuanAnh',members:[{id:2,name:'TuyetMinh'}],messages:[]}));
 assert.deepEqual(verifiedGroupNames(state.historyByChat[chatId]).sort(),['TuanAnh','TuyetMinh']);state=reducer(state,invalidateRoomMembership(chatId));assert.deepEqual(verifiedGroupNames(state.historyByChat[chatId]),[]);
 state=reducer(state,seedRoomSnapshot({chatId,owner:'TuanAnh',members:[],messages:[]}));assert.deepEqual(verifiedGroupNames(state.historyByChat[chatId]),['TuanAnh']);
});

test('The same raw room list is filtered separately for owner, joined account, and outsider',()=>{
 const snapshot={roomServerConfirmed:true,roomReportedOwner:'TuanAnh',roomMembers:[{id:2,name:'TuyetMinh'}]};
 assert.equal(hasVerifiedGroupMembership(snapshot,'TuanAnh'),true);assert.equal(hasVerifiedGroupMembership(snapshot,'TuyetMinh'),true);assert.equal(hasVerifiedGroupMembership(snapshot,'Khoi60'),false);assert.equal(hasVerifiedGroupMembership({...snapshot,roomServerConfirmed:false},'TuyetMinh'),false);
});
