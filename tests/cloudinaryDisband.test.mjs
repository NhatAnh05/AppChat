import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudinaryConfig,cloudResource,cloudDeliveryUrl,parseCloudUploadResponse} from '../src/services/cloudinaryMedia.ts';
import {uploadMedia} from '../src/services/mediaUpload.ts';
import {encodeMediaCollection,parseMediaCollection} from '../src/services/mediaMessage.ts';
import {makeRoomMessageRequest,mapRoomMessage} from '../src/services/roomChatProtocol.ts';
import {currentSessionSignal} from '../src/services/sessionScope.ts';
import {handleGroupDisband} from '../server/group-disband-handler.mjs';
import {parseDisbandAck,parseDisbandNotice} from '../src/services/groupDisbandProtocol.ts';
const config={cloudName:'lyra_test',uploadPreset:'classroom'};
const session=currentSessionSignal();
class FakeXHR {
 static instances=[];static mode='ok';upload={};status=0;response=null;
 constructor(){FakeXHR.instances.push(this);}
 open(method,url){this.method=method;this.url=url;}
 send(data){this.data=data;const resource=this.url.split('/').at(-2);queueMicrotask(()=>{if(this.aborted)return;this.upload.onprogress?.({lengthComputable:true,total:10,loaded:5});this.status=FakeXHR.mode==='error'?400:200;this.response=FakeXHR.mode==='error'?{error:{message:'bad preset'}}:{secure_url:`https://res.cloudinary.com/lyra_test/${resource}/upload/v123/folder/test.${resource==='image'?'jpg':resource==='video'?'mp4':'pdf'}`,resource_type:resource,type:'upload'};this.onload?.();});}
 abort(){this.aborted=true;this.onabort?.();}
}
globalThis.XMLHttpRequest=FakeXHR;
const opts=(extra={})=>({signal:session,config,onProgress(){},...extra});
test('Cloudinary requires explicit classroom public-media opt-in and valid configuration',()=>{
 assert.equal(cloudinaryConfig({}),null);assert.equal(cloudinaryConfig({VITE_CLOUDINARY_CLOUD_NAME:'lyra_test',VITE_CLOUDINARY_UPLOAD_PRESET:'classroom'}),null);
 assert.deepEqual(cloudinaryConfig({VITE_CLOUDINARY_CLOUD_NAME:'lyra_test',VITE_CLOUDINARY_UPLOAD_PRESET:'classroom',VITE_CLOUDINARY_PUBLIC_MEDIA:'1'}),config);
 assert.equal(cloudinaryConfig({VITE_CLOUDINARY_CLOUD_NAME:'bad/name',VITE_CLOUDINARY_UPLOAD_PRESET:'classroom',VITE_CLOUDINARY_PUBLIC_MEDIA:'1'}),null);
});
test('only own HTTPS versioned Cloudinary upload URLs are accepted',()=>{
 const path='https://res.cloudinary.com/lyra_test/image/upload/v123/a.jpg';assert.equal(cloudDeliveryUrl(path,'lyra_test','image'),path);
 for(const bad of [path.replace('res.cloudinary.com','evil.com'),path.replace('lyra_test','other'),path.replace('https:','http:'),path.replace('/upload/','/authenticated/'),path+'?foo=bar',path.replace('/v123/','/'),path.replace('a.jpg','x%2fy.jpg')])assert.equal(cloudDeliveryUrl(bad,'lyra_test'),null);
 assert.throws(()=>parseCloudUploadResponse({secure_url:path,resource_type:'raw',type:'upload'},config,'image'));
});
test('upload all four media types offline-compatible via Cloudinary in personal and group chats',async()=>{
 for(const group of [false,true])for(const [mime,kind,name] of [['image/jpeg','image','x.jpg'],['video/mp4','video','x.mp4'],['application/pdf','file','x.pdf'],['audio/wav','audio','x.wav']]){
  const progress=[];const file=new File([new Uint8Array(5000)],name,{type:mime});const media=await uploadMedia(file,kind,'Alice',group?'Team':'Bob',group,session,opts({roomMembers:async()=>['Alice','Bob'],onProgress:p=>progress.push(p)}));
  const xhr=FakeXHR.instances.at(-1);assert.equal(xhr.url,`https://api.cloudinary.com/v1_1/lyra_test/${cloudResource(mime)}/upload`);assert.equal(xhr.data.get('upload_preset'),'classroom');assert.equal(xhr.data.get('file').name,name);assert.equal(xhr.data.has('api_secret'),false);assert.equal(xhr.withCredentials,false);assert.deepEqual(progress,[50,100]);assert.equal(media.kind,kind);
  const packet=encodeMediaCollection([media]);assert.deepEqual(parseMediaCollection(packet).items[0],media);
  if(group){const wire=makeRoomMessageRequest('Team',packet).data.data;const mapped=mapRoomMessage({id:1,name:'Alice',to:'Team',type:1,mes:wire.mes,createAt:'2026-12-12T00:00:00Z'},'Team');assert.equal(parseMediaCollection(mapped.content).items[0].url,media.url);}
 }
});
test('no config, invalid membership and HTTP failure never produce a sendable attachment',async()=>{
 const file=new File(['test'],'x.txt',{type:'text/plain'});const n=FakeXHR.instances.length;
 await assert.rejects(uploadMedia(file,'file','Alice','Bob',false,session),/Chưa cấu hình/);
 await assert.rejects(uploadMedia(file,'file','Alice','Team',true,session,opts({roomMembers:async()=>['Bob']})),/thành viên/);assert.equal(FakeXHR.instances.length,n);
 FakeXHR.mode='error';try{await assert.rejects(uploadMedia(file,'file','Alice','Bob',false,session,opts()),/HTTP 400/);}finally{FakeXHR.mode='ok';}
});
test('abort in-flight upload rejects and does not return URL',async()=>{
 const ctrl=new AbortController();const p=uploadMedia(new File(['test'],'x.txt',{type:'text/plain'}),'file','Alice','Bob',false,session,opts({signal:ctrl.signal}));ctrl.abort();await assert.rejects(p,/hủy|abort/i);assert.equal(FakeXHR.instances.at(-1).aborted,true);
});
function repositoryFixture(){let state={room:{id:'r1',name:'Team',ownerId:'a',memberIds:['a','b'],deleted:false},receipts:{},outbox:[]};return {get state(){return state},async transaction(fn){const next=structuredClone(state);const value=await fn({findReceiptForUpdate:async(a,r)=>next.receipts[`${a}:${r}`],findRoomForUpdate:async name=>name==='Team'?next.room:null,markRoomDisbanded:async()=>{next.room.deleted=true;next.room.memberIds=[];},saveReceipt:async(a,r,receipt)=>{next.receipts[`${a}:${r}`]=receipt},enqueueOutbox:async event=>next.outbox.push(event)});state=next;return value;}};}
test('only authenticated owner can disband, commit then ACK, notify all members, replay safe',async()=>{
 const repository=repositoryFixture();const payload={name:'Team',requestId:'r123'};
 for(const actorId of ['', 'b','c']){const frame=await handleGroupDisband({actorId,payload:{...payload,ownerId:'a'},repository});assert.equal(frame.status,'error');assert.equal(repository.state.room.deleted,false);}
 const ack=await handleGroupDisband({actorId:'a',payload,repository});assert.equal(parseDisbandAck(ack,'GROUP_DISBAND','Team','r123'),true);assert.equal(repository.state.room.deleted,true);assert.deepEqual(repository.state.room.memberIds,[]);assert.deepEqual(repository.state.outbox[0].recipientIds,['a','b']);assert.equal(parseDisbandNotice(repository.state.outbox[0].frame),'Team');assert.equal(parseDisbandNotice({...repository.state.outbox[0].frame,event:'SEND_CHAT'}),null);
 assert.deepEqual(await handleGroupDisband({actorId:'a',payload,repository}),ack);assert.equal(repository.state.outbox.length,1);assert.equal((await handleGroupDisband({actorId:'b',payload,repository})).status,'error');
});
test('transaction failure never reports success or broadcasts',async()=>{
 const repository={transaction:async()=>{throw Error('DB unavailable')}};const ack=await handleGroupDisband({actorId:'a',payload:{name:'Team',requestId:'abc'},repository});assert.equal(ack.status,'error');assert.equal(ack.data.deleted,undefined);assert.throws(()=>parseDisbandAck(ack,'GROUP_DISBAND','Team','abc'));
});
