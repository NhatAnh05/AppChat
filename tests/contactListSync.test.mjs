import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readStableContactList} from '../src/services/contactListSync.ts';
import {CONTACT_LIST_REFRESH_MS,CONTACT_LIST_EVENT_MIN_MS} from '../src/services/chatRefreshPolicy.ts';
const storage=new Map();globalThis.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
class Socket {static CONNECTING=0;static OPEN=1;static CLOSED=3;static all=[];readyState=0;sent=[];onopen=null;onclose=null;onmessage=null;onerror=null;constructor(){Socket.all.push(this)}open(){this.readyState=1;this.onopen?.({})}send(raw){this.sent.push(JSON.parse(raw).data)}receive(frame){this.onmessage?.({data:JSON.stringify(frame)})}close(){this.readyState=3;this.onclose?.({})}}
globalThis.WebSocket=Socket;
const {contactService,parseUserListResponse}=await import('../src/services/contactService.ts');
const {loginAccount,disconnectLoginSession}=await import('../src/services/loginService.ts');
const tick=()=>new Promise(r=>setTimeout(r,0));
const team={name:'Team',type:1,actionTime:''};
const read=(file)=>readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
test('Normalize wrapped contacts and numeric strings without duplicate rooms',()=>{
 assert.deepEqual(parseUserListResponse({userList:[{...team,type:'1'}, {...team,name:'TEAM'},{name:'Team',type:'0'}]}),[team,{name:'Team',type:0,actionTime:''}]);
 assert.deepEqual(parseUserListResponse({data:[]}),[]);
});
test('Reject invalid or ambiguous snapshots, rather than silently erase membership',()=>{
 assert.equal(parseUserListResponse({list:[],userList:[team]}),null);
 assert.equal(parseUserListResponse([team,{name:'Broken',type:2}]),null);
 assert.equal(parseUserListResponse({not:'array'}),null);
});
test('Read again after a membership revision changes in flight',async()=>{
 let rev=0,calls=0;
 const value=await readStableContactList(async()=>{calls++;if(calls===1){rev++;return []}return [team]},()=>rev,()=>{});
 assert.deepEqual(value,[team]);assert.equal(calls,2);
});
test('Abort old account refresh instead of publishing old contacts',async()=>{
 let active=true;
 await assert.rejects(readStableContactList(async()=>{active=false;return [team]},()=>0,()=>{if(!active)throw Error('signed out')}),/signed out/);
});
test('Fresh list read queues separately; regular callers coalesce; next response replaces old snapshot',async()=>{
 disconnectLoginSession();const login=loginAccount({username:'alice',password:'test'});const s=Socket.all.at(-1);s.open();s.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'token'}});await login;
 try{
  const a=contactService.getUserList();assert.equal(contactService.getUserList(),a);
  const b=contactService.getUserList({fresh:true});assert.notEqual(a,b);await tick();assert.equal(s.sent.filter(x=>x.event==='GET_USER_LIST').length,1);
  s.receive({event:'GET_USER_LIST',status:'success',data:[]});assert.deepEqual(await a,[]);await tick();assert.equal(s.sent.filter(x=>x.event==='GET_USER_LIST').length,2);
  s.receive({event:'GET_USER_LIST',status:'success',data:{userList:[{...team,type:'1'}]}});assert.deepEqual(await b,[team]);
 }finally{disconnectLoginSession()}
});
test('Refresh wiring: polling, focus, visibility, targeted verification and manual refresh even for empty groups',()=>{
 const app=read('App.tsx'),dashboard=read('components/GroupDashboard.tsx'),list=read('components/ChatList.tsx');
 assert.equal(CONTACT_LIST_REFRESH_MS,30_000);assert.ok(CONTACT_LIST_EVENT_MIN_MS>=5000);
 assert.match(app,/setInterval\(refresh,CONTACT_LIST_REFRESH_MS\)/);assert.match(app,/addEventListener\('focus',refresh\)/);assert.match(app,/if\(!group\)return;\s*roomBuffer\.push\(data\);/);assert.match(app,/memberRefreshTimes\.current\.set\(key,now\);\s*void dispatch\(fetchRoomChatHistory/);
 assert.doesNotMatch(dashboard,/lyra-groups-list-header" hidden/);assert.match(list,/aria-label="Đồng bộ danh sách"/);
});
