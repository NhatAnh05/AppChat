import test from 'node:test';
import assert from 'node:assert/strict';
import { GroupMembershipEvents, verifiedGroupRole, canReceiveGroupMessage, matchesGroupFilter } from '../src/services/groupMembershipEvents.ts';
import { GroupRealtimeBuffer } from '../src/services/groupRealtimeBuffer.ts';
import { groupDisbandEvent, parseDisbandAck } from '../src/services/groupDisbandProtocol.ts';
import { parseRoomHistoryResponse } from '../src/services/roomChatProtocol.ts';
const roster=(names,extra={})=>({roomServerConfirmed:true,roomReportedOwner:'Alice',roomMembers:names.map((name,i)=>({id:i+1,name})),error:null,...extra});
test('Owner is recognized from own even when absent in userList; member and stranger distinct',()=>{
 const r=roster(['Bob']);assert.equal(verifiedGroupRole(r,'alice'),'owner');assert.equal(verifiedGroupRole(r,'bob'),'non_owner');assert.equal(verifiedGroupRole(r,'Eve'),'unknown');
 assert.equal(matchesGroupFilter(verifiedGroupRole(r,'Alice'),'non_owner'),false);assert.equal(matchesGroupFilter(verifiedGroupRole(r,'Bob'),'owner'),false);assert.equal(matchesGroupFilter('unknown','owner'),false);
 assert.equal(verifiedGroupRole({...r,roomServerConfirmed:false},'Alice'),'unknown');
});
test('Group realtime requires both receiver and sender in verified roster, owner included',()=>{
 const r=roster(['Bob']);assert.equal(canReceiveGroupMessage(r,'Alice','Bob'),true);assert.equal(canReceiveGroupMessage(r,'Bob','Alice'),true);assert.equal(canReceiveGroupMessage(r,'Eve','Bob'),false);assert.equal(canReceiveGroupMessage(r,'Alice','Eve'),false);assert.equal(canReceiveGroupMessage({...r,error:'timeout'},'Alice','Bob'),false);
});
test('First read is baseline, only newly confirmed members generate notices, dedup and partial snapshots safe',()=>{
 const t=new GroupMembershipEvents();assert.deepEqual(t.observe('Team','Alice',roster(['Bob'])),[]);
 assert.deepEqual(t.observe('Team','Alice',roster(['Bob','Eve'],{roomMembersError:'partial'})),[]);
 assert.deepEqual(t.observe('Team','Alice',roster(['Bob','Eve','eve'])),['Eve']);
 assert.deepEqual(t.observe('TEAM','Alice',roster(['Bob','Eve'])),[]);
 assert.deepEqual(t.observe('Team','Alice',roster(['Bob'])),[]);assert.deepEqual(t.observe('Team','Alice',roster(['Bob','Eve'])),[]);
 assert.deepEqual(t.observe('Team','Outsider',roster(['Bob','Eve','Mallory'])),[]);
 t.forget('TEAM');assert.deepEqual(t.observe('Team','Alice',roster(['Bob','Eve'])),[]);
});
test('Buffer releases new sender only after roster verifies sender and receiver',()=>{
 const b=new GroupRealtimeBuffer(20,1000), row={id:1,name:'Eve',to:'Team',type:1,mes:'hello'};b.push(row,10);
 assert.equal(b.drain(['Team'],20,m=>canReceiveGroupMessage(roster(['Bob']),'Alice',m.name)).length,0);
 assert.equal(b.drain(['Team'],30,m=>canReceiveGroupMessage(roster(['Bob','Eve']),'Alice',m.name)).length,1);
 assert.equal(b.drain(['Team'],40).length,0);
});
test('Disband requires explicit capability and a matching request, room and deletion acknowledgement',()=>{
 assert.equal(groupDisbandEvent(undefined),undefined);assert.equal(groupDisbandEvent('OUT_ROOM'),undefined);assert.equal(groupDisbandEvent('GROUP_DISBAND'), 'GROUP_DISBAND');
 const f={event:'GROUP_DISBAND',status:'success',data:{name:'Team',requestId:'a',deleted:true}};
 assert.equal(parseDisbandAck(f,'GROUP_DISBAND','Team','a'),true);assert.equal(parseDisbandAck(f,'GROUP_DISBAND','Other','a'),null);assert.equal(parseDisbandAck(f,'GROUP_DISBAND','Team','b'),null);assert.equal(parseDisbandAck({...f,data:{...f.data,deleted:false}},'GROUP_DISBAND','Team','a'),null);assert.throws(()=>parseDisbandAck({...f,status:'error',mes:'Forbidden'},'GROUP_DISBAND','Team','a'),/Forbidden/);
});
test('Missing roster can verify owner but cannot produce join event or count an outsider',()=>{
 const parsed=parseRoomHistoryResponse({event:'GET_ROOM_CHAT_MES',status:'success',data:{name:'Team',own:'Alice',chatData:[]}},'Team');assert.equal(parsed.status,'success');
 const s={roomServerConfirmed:true,roomReportedOwner:parsed.room.reportedOwner,roomMembers:parsed.room.user,roomMembersError:parsed.membersError};
 assert.equal(verifiedGroupRole(s,'Alice'),'owner');assert.equal(canReceiveGroupMessage(s,'Alice','Bob'),false);assert.deepEqual(new GroupMembershipEvents().observe('Team','Alice',s),[]);
});
