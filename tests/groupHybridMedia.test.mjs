import test from 'node:test';
import assert from 'node:assert/strict';
import {peerUrl,parsePeerUrl,sameRef,roomMediaAudience,canServePeerMedia,hasCurrentRoomMediaMembers,sha256} from '../src/services/hybridMediaProtocol.ts';
import {encodeMediaCollection,parseMediaCollection} from '../src/services/mediaMessage.ts';
import {makeRoomMessageRequest,mapRoomMessage} from '../src/services/roomChatProtocol.ts';
import {prepareLegacyMedia as uploadMedia} from '../src/services/mediaUpload.ts';
import {readPeerMedia,readPeerMediaForRequester,storePeerMedia} from '../src/services/hybridMediaCache.ts';
import {currentSessionSignal} from '../src/services/sessionScope.ts';
import {verifiedMediaRoomMembers} from '../src/services/groupMediaRoster.ts';
import {loginAccount,disconnectLoginSession} from '../src/services/loginService.ts';
import {startHybridMediaResponder} from '../src/services/hybridMediaTransport.ts';
const groupRef={scope:'room',id:'12345678-1234-4321-1234-123456789012',owner:'Alice',peer:'Nhóm A',mime:'video/mp4',size:5000,sha256:'a'.repeat(64)};
const members=['Alice','Bob','Carol'];
const entries=new Map();
// Test-only IndexedDB stand-in: async requests and transaction completion.
globalThis.indexedDB={open(){const req={result:{close(){},transaction(){const tx={abort(){tx.onabort?.();},objectStore(){return {get(key){const r={result:entries.get(key)};queueMicrotask(()=>r.onsuccess?.());return r;},getAll(){const r={result:[...entries.values()]};queueMicrotask(()=>{r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return r;},put(entry){entries.set(entry.key,structuredClone(entry));},delete(key){entries.delete(key);}};}};return tx;}}};queueMicrotask(()=>req.onsuccess?.());return req;}};
const ss=new Map();globalThis.sessionStorage={getItem:k=>ss.get(k)??null,setItem:(k,v)=>ss.set(k,v),removeItem:k=>ss.delete(k)};
class FakeSocket {
 static OPEN=1;static CONNECTING=0;static instances=[];
 readyState=0;sent=[];constructor(){FakeSocket.instances.push(this);}
 open(){this.readyState=1;this.onopen?.({});}
 receive(frame){this.onmessage?.({data:JSON.stringify(frame)});}
 send(raw){const frame=JSON.parse(raw);this.sent.push(frame);}
 close(){this.readyState=3;this.onclose?.({});}
}
globalThis.WebSocket=FakeSocket;
class FakeRTC {
 static instances=[]; iceGatheringState='complete';connectionState='new';
 constructor(){FakeRTC.instances.push(this);}
 async setRemoteDescription(d){this.remoteDescription=d;}
 async createAnswer(){return {type:'answer',sdp:'v=0\r\n'};}
 async setLocalDescription(d){this.localDescription=d;}
 close(){this.connectionState='closed';}
}
globalThis.RTCPeerConnection=FakeRTC;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check){for(let i=0;i<100;i++){if(check())return;await sleep(5);}assert.fail('Timed out awaiting mock operation');}
async function login(){disconnectLoginSession();const p=loginAccount({username:'Alice',password:'fake'});const s=FakeSocket.instances.at(-1);s.open();s.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'fake-token'}});await p;return s;}
function rosterResponse(s,names,own,status='success'){const event=s.sent.filter(x=>['GET_ROOM_CHAT_MES','CHAT_PEOPLE_GET_MES'].includes(x.data.event)).at(-1).data.event;s.receive({event,status,data:{name:'Nhóm A',chatMess:[],...(own?{own}:{}),...(names===null?{}:{user:names.map((name,i)=>({name,id:i+1}))})}});}
const historyCount=s=>s.sent.filter(x=>['GET_ROOM_CHAT_MES','CHAT_PEOPLE_GET_MES'].includes(x.data.event)).length;
const mediaSignals=s=>s.sent.filter(x=>x.data.event==='SEND_CHAT').map(x=>({to:x.data.data.to,...JSON.parse(x.data.data.mes.slice('LYRA_CALL_V1:'.length))}));
function offer(s,ref,from){const transferId=crypto.randomUUID();s.receive({event:'SEND_CHAT',status:'success',data:{name:from,to:'Alice',type:0,mes:'LYRA_CALL_V1:'+JSON.stringify({type:'media-offer',transferId,ref,sdp:'v=0\r\n',at:Date.now()})}});return transferId;}

test('room descriptor survives SEND_CHAT and room history, cannot impersonate personal/another room',()=>{
 const url=peerUrl(groupRef);assert.deepEqual(parsePeerUrl(url),groupRef);assert.equal(sameRef(groupRef,{...groupRef,scope:undefined}),false);assert.equal(sameRef(groupRef,{...groupRef,peer:'Nhóm B'}),false);assert.throws(()=>peerUrl({...groupRef,scope:'invalid'}));
 const text=encodeMediaCollection([{kind:'video',name:'clip.mp4',url,size:5000}]);const wire=makeRoomMessageRequest(groupRef.peer,text).data.data;assert.equal(wire.type,'room');assert.equal(wire.to,groupRef.peer);const msg=mapRoomMessage({id:42,name:'Alice',to:wire.to,mes:wire.mes,type:1,createAt:'2026-12-12T00:00:00Z'},groupRef.peer);assert.deepEqual(parsePeerUrl(parseMediaCollection(msg.content).items[0].url),groupRef);
});
test('original audience and fresh membership are separate checks',()=>{
 const audience=roomMediaAudience('Alice',[' Alice ','BOB','bob','Carol']);assert.deepEqual(audience,['bob','carol']);assert.throws(()=>roomMediaAudience('Alice',['Bob']));
 for(const name of ['Bob','Carol']){assert.ok(canServePeerMedia(groupRef,'Alice',name,audience));assert.ok(hasCurrentRoomMediaMembers(groupRef,name,members));}
 assert.equal(canServePeerMedia(groupRef,'Alice','Mallory',audience),false);assert.equal(canServePeerMedia(groupRef,'Bob','Carol',audience),false);assert.equal(hasCurrentRoomMediaMembers(groupRef,'Bob',['Alice','Carol']),false);assert.equal(hasCurrentRoomMediaMembers(groupRef,'Bob',['Bob','Carol']),false);assert.equal(canServePeerMedia({...groupRef,scope:undefined,peer:'Bob'},'Alice','Carol',audience),false);
});
test('prepare all four large media kinds for group, store one original for multiple authorized recipients',async()=>{
 const session=currentSessionSignal();for(const [mime,kind,name] of [['image/jpeg','image','x.jpg'],['video/mp4','video','x.mp4'],['application/pdf','file','x.pdf'],['audio/wav','audio','x.wav']]){
 const bytes=new Uint8Array(5000).fill(71);const item=await uploadMedia(new File([bytes],name,{type:mime}),kind,'Alice','Nhóm A',true,session,{signal:session,onProgress(){},roomMembers:async()=>members});const ref=parsePeerUrl(item.url);assert.equal(ref.scope,'room');assert.equal(ref.peer,'Nhóm A');assert.equal(ref.sha256,await sha256(bytes.buffer));
 for(const person of ['Bob','Carol'])assert.deepEqual(new Uint8Array(await (await readPeerMediaForRequester('Alice',person,ref,session)).arrayBuffer()),bytes);
 assert.equal(await readPeerMediaForRequester('Alice','Mallory',ref,session),null);assert.equal(await readPeerMedia('Bob',ref,session),null);assert.equal(await readPeerMediaForRequester('Alice','Bob',{...ref,peer:'Nhóm B'},session),null);
 await storePeerMedia('Bob',ref,new Blob([bytes],{type:mime}),session);assert.equal((await readPeerMedia('Bob',ref,session)).size,5000);assert.equal(await readPeerMediaForRequester('Bob','Carol',ref,session),null);
 }
});
test('group roster uses confirmed server response; coalesces reads and rejects missing/self-absent roster',async()=>{const s=await login();try{const session=currentSessionSignal();const a=verifiedMediaRoomMembers('Nhóm A','Alice',session),b=verifiedMediaRoomMembers('Nhóm A','Alice',session);assert.equal(a,b);await until(()=>historyCount(s)===1);rosterResponse(s,members);assert.deepEqual(await a,members);const c=verifiedMediaRoomMembers('Nhóm A','Alice',session);await until(()=>historyCount(s)===2);rosterResponse(s,null);await assert.rejects(c,/danh sách thành viên/);const d=verifiedMediaRoomMembers('Nhóm A','Alice',session);await until(()=>historyCount(s)===3);rosterResponse(s,['Bob']);await assert.rejects(d,/chưa xác minh/);}finally{disconnectLoginSession();}});
test('responder authorizes two recipients concurrently; denies outsiders and removed members before RTC',async()=>{const s=await login();const session=currentSessionSignal();const bytes=new Uint8Array(5000).fill(3);const ref={...groupRef,sha256:await sha256(bytes.buffer)};await storePeerMedia('Alice',ref,new Blob([bytes],{type:ref.mime}),session,members);const cleanup=startHybridMediaResponder('Alice',session);try{
 const b=offer(s,ref,'Bob'),c=offer(s,ref,'Carol');await until(()=>historyCount(s)===1);rosterResponse(s,members);await until(()=>mediaSignals(s).filter(x=>x.type==='media-answer').length===2);assert.deepEqual(new Set(mediaSignals(s).filter(x=>x.type==='media-answer').map(x=>x.transferId)),new Set([b,c]));assert.equal(FakeRTC.instances.length,2);
 // Close active transfers before requesting more.
 cleanup();const stop=startHybridMediaResponder('Alice',session);try{const outsider=offer(s,ref,'Mallory');await until(()=>mediaSignals(s).some(x=>x.transferId===outsider));assert.equal(mediaSignals(s).find(x=>x.transferId===outsider).type,'media-deny');assert.equal(historyCount(s),1);const removed=offer(s,ref,'Bob');await until(()=>historyCount(s)===2);rosterResponse(s,['Alice','Carol']);await until(()=>mediaSignals(s).some(x=>x.transferId===removed));assert.equal(mediaSignals(s).find(x=>x.transferId===removed).type,'media-deny');assert.equal(FakeRTC.instances.length,2);}finally{stop();}
 }finally{cleanup();disconnectLoginSession();}});

test('Owner omitted from userList can prepare group media using fresh own, without granting historical senders',async()=>{
 const s=await login();try{
  const session=currentSessionSignal();
  for(const [index,[mime,kind,name]] of [['image/jpeg','image','owner.jpg'],['video/mp4','video','owner.mp4'],['application/pdf','file','owner.pdf'],['audio/wav','audio','owner.wav']].entries()){
   const file=new File([new Uint8Array(5000).fill(42)],name,{type:mime});
   const pending=uploadMedia(file,kind,'Alice','Nhóm A',true,session);
   await until(()=>historyCount(s)===index+1);rosterResponse(s,['Bob'],'Alice');
   const media=await pending;const ref=parsePeerUrl(media.url);assert.equal(ref.owner,'Alice');assert.equal(ref.scope,'room');
   assert.equal((await readPeerMediaForRequester('Alice','Bob',ref,session)).size,5000);
   assert.equal(await readPeerMediaForRequester('Alice','Khoi60',ref,session),null);
  }
 }finally{disconnectLoginSession();}
});
test('Fresh owner metadata also allows another member to receive from the creator, statusless owner cannot grant access',async()=>{
 const s=await login();try{
  const session=currentSessionSignal();
  const p=verifiedMediaRoomMembers('Nhóm A','Alice',session);await until(()=>historyCount(s)===1);rosterResponse(s,['Alice'],'Bob');
  const names=await p;assert.deepEqual(names,['Alice','Bob']);assert.ok(hasCurrentRoomMediaMembers({...groupRef,owner:'Bob'},'Alice',names));
  const unverified=verifiedMediaRoomMembers('Nhóm A','Alice',session);const checked=assert.rejects(unverified,/danh sách thành viên/);await until(()=>historyCount(s)===2);s.receive({event:'GET_ROOM_CHAT_MES',data:{name:'Nhóm A',own:'Alice',userList:[{id:1,name:'Bob'}],chatData:[]}});await checked;
 }finally{disconnectLoginSession();}
});
test('Fresh room read explicitly denied by server still blocks owner media',async()=>{
 const s=await login();try{
  const session=currentSessionSignal();const p=verifiedMediaRoomMembers('Nhóm A','Alice',session);const checked=assert.rejects(p,/not a member/);
  await until(()=>historyCount(s)===1);s.receive({event:'GET_ROOM_CHAT_MES',status:'error',mes:'You are not a member'});await checked;
  await assert.rejects(verifiedMediaRoomMembers('Nhóm A','Alice',session),/từ chối/);assert.equal(historyCount(s),1);
 }finally{disconnectLoginSession();}
});
