import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CALL_PREFIX, encodeCallFrames, createCallFrameDecoder } from '../src/services/callSdpTransport.ts';
import { callIceConfiguration, createCallNegotiation } from '../src/services/callRtc.ts';

const at=Date.now();
const big={type:'offer',callId:'call-1',sdp:{type:'offer',sdp:'v=0\r\n'+('a=rtpmap:96 VP8/90000\r\na=fmtp:96 abc=def\r\n').repeat(400)}};
test('Video SDP is split into bounded SEND_CHAT strings and reconstructed exactly, even out of order',()=>{
  assert.ok(JSON.stringify(big).length>10000);
  const frames=encodeCallFrames(big,at,'transfer-1');assert.ok(frames.length>1);assert.ok(frames.every(x=>x.length<3500&&x.startsWith(CALL_PREFIX)));
  const decode=createCallFrameDecoder();let result=null;
  for(const frame of [...frames].reverse()){const value=decode('alice',frame,at);if(value)result=value;}
  assert.deepEqual(result,{...big,at});
  for(const frame of frames)assert.equal(decode('alice',frame,at),null);
});
test('Reassembly isolates sender and call, rejects missing, expired and conflicting pieces',()=>{
  const frames=encodeCallFrames(big,at,'transfer-2');const decode=createCallFrameDecoder();
  assert.equal(decode('alice',frames[0],at),null);
  for(const frame of frames.slice(1))assert.equal(decode('mallory',frame,at),null);
  for(const frame of frames.slice(1))assert.equal(decode('alice',frame,at+120001),null);
  const changed=JSON.parse(frames[0].slice(CALL_PREFIX.length));changed.chunk='AAAA';
  assert.equal(decode('alice',CALL_PREFIX+JSON.stringify(changed),at),null);
  for(const frame of frames.slice(1))assert.equal(decode('alice',frame,at),null);
});
test('Small voice/control packets remain compatible and oversized non-SDP packets are rejected',()=>{
  const packet={type:'invite',mode:'voice',callId:'voice-1'};
  const frames=encodeCallFrames(packet,at,'transfer-3');assert.equal(frames.length,1);
  assert.deepEqual(createCallFrameDecoder()('alice',frames[0],at),{...packet,at});
  assert.throws(()=>encodeCallFrames({type:'ice',callId:'call-1',candidate:'x'.repeat(11000)},at,'x'),/giới hạn/);
});
test('TURN is optional; incomplete or non-TURN configuration does not enable a relay',()=>{
  assert.equal(callIceConfiguration().iceServers.length,1);
  assert.equal(callIceConfiguration({VITE_RTC_TURN_URLS:'https://invalid.example',VITE_RTC_TURN_USERNAME:'u',VITE_RTC_TURN_CREDENTIAL:'p'}).iceServers.length,1);
  assert.equal(callIceConfiguration({VITE_RTC_TURN_URLS:'turn:relay.example:3478'}).iceServers.length,1);
  const config=callIceConfiguration({VITE_RTC_TURN_URLS:'turn:relay.example:3478,turns:relay.example:5349?transport=tcp',VITE_RTC_TURN_USERNAME:'u',VITE_RTC_TURN_CREDENTIAL:'p'});
  assert.deepEqual(config.iceServers[1],{urls:['turn:relay.example:3478','turns:relay.example:5349?transport=tcp'],username:'u',credential:'p'});
});
function fakePeer(){return {signalingState:'stable',localDescription:null,remoteDescription:null,log:[],async createOffer(){return {type:'offer',sdp:'offer-sdp'}},async createAnswer(){return {type:'answer',sdp:'answer-sdp'}},async setLocalDescription(sdp){this.log.push('local:'+sdp.type);this.localDescription=sdp;this.signalingState=sdp.type==='offer'?'have-local-offer':'stable';},async setRemoteDescription(sdp){this.log.push('remote:'+sdp.type);this.remoteDescription=sdp;this.signalingState=sdp.type==='offer'?'have-remote-offer':'stable';},async addIceCandidate(c){assert.ok(this.remoteDescription);this.log.push('ice:'+c.candidate);}}}
test('Local ICE is sent after SDP and early remote ICE waits for the remote description',async()=>{
  const peer=fakePeer(),sent=[];const exchange=createCallNegotiation(peer,()=>true,async data=>{sent.push(data.type)},()=>assert.fail('ICE error'));
  await exchange.localCandidate({candidate:'local-1'});await exchange.remoteCandidate({candidate:'remote-1'});assert.deepEqual(sent,[]);assert.deepEqual(peer.log,[]);
  await exchange.offer();assert.deepEqual(sent,['offer','ice']);
  await exchange.description({type:'answer',sdp:'ok'});await exchange.description({type:'answer',sdp:'duplicate'});
  assert.deepEqual(peer.log,['local:offer','remote:answer','ice:remote-1']);
});
test('Callee answers once even with duplicate offer, and a closed call cannot transmit stale SDP',async()=>{
  const peer=fakePeer(),sent=[];let live=true;const exchange=createCallNegotiation(peer,()=>live,async data=>{sent.push(data.type)},()=>{});
  await exchange.remoteCandidate({candidate:'early'});await exchange.description({type:'offer',sdp:'ok'});await exchange.description({type:'offer',sdp:'duplicate'});
  assert.deepEqual(sent,['answer']);assert.deepEqual(peer.log,['remote:offer','ice:early','local:answer']);
  live=false;await assert.rejects(exchange.offer(),/kết thúc/);assert.deepEqual(sent,['answer']);
});
test('ICE rejection is reported without discarding subsequent candidates',async()=>{
  const peer=fakePeer();const add=peer.addIceCandidate.bind(peer);peer.addIceCandidate=async candidate=>{if(candidate.candidate==='bad')throw new Error('bad candidate');await add(candidate)};
  let errors=0;const exchange=createCallNegotiation(peer,()=>true,async()=>{},()=>errors++);
  await exchange.remoteCandidate({candidate:'bad'});await exchange.remoteCandidate({candidate:'good'});await exchange.description({type:'offer',sdp:'ok'});
  assert.equal(errors,1);assert.ok(peer.log.includes('ice:good'));
});
test('Video has a muted inline rendering element and a separate audio element with user playback recovery',()=>{
  const ui=readFileSync(new URL('../src/components/CallOverlay.tsx',import.meta.url),'utf8');
  assert.match(ui,/<video ref=\{remoteVideo\} autoPlay playsInline muted/);
  assert.match(ui,/state.mode==='voice'\|\|state.mode==='video'\) && <audio ref=\{remoteAudio\}/);
  assert.match(ui,/playbackBlocked&&[\s\S]+onClick=\{\(\)=>void playRemote\(\)\}/);
  assert.match(ui,/CONNECTION_TIMEOUT/);assert.match(ui,/session.addEventListener\('abort'/);
});

test('Fragmented video signaling uses only teacher SEND_CHAT; receiver reassembles once and old-call cancellation stops wire sends',async()=>{
  // Exact client transport with a fake authenticated WebSocket, not a fake API in production.
  globalThis.window=globalThis;
  const store=new Map();globalThis.sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Socket{
    static OPEN=1;static CONNECTING=0;static instances=[];
    readyState=0;sent=[];onopen=null;onmessage=null;onerror=null;onclose=null;
    constructor(){Socket.instances.push(this)}
    open(){this.readyState=1;this.onopen?.({})}
    send(value){this.sent.push(JSON.parse(value))}
    receive(value){this.onmessage?.({data:JSON.stringify(value)})}
    close(){this.readyState=3;this.onclose?.({})}
  }
  globalThis.WebSocket=Socket;
  const {loginAccount,disconnectLoginSession}=await import('../src/services/loginService.ts');
  const {sendCallPacket,subscribeCallPackets}=await import('../src/services/callTransport.ts');
  const start=loginAccount({username:'alice',password:'test-password'});
  const socket=Socket.instances.at(-1);socket.open();socket.receive({event:'LOGIN',status:'success',data:{RE_LOGIN_CODE:'test-code'}});await start;
  const chatFrames=()=>socket.sent.filter(f=>f.data.event==='SEND_CHAT');
  const seen=[];const off=subscribeCallPackets('alice',p=>seen.push(p));
  try{
    await sendCallPacket('bob',big);
    const frames=chatFrames();assert.ok(frames.length>1);assert.ok(frames.every(f=>f.action==='onchat'&&f.data.data.type==='people'&&f.data.data.to==='bob'&&f.data.data.mes.length<3500));
    const deliver=(frame,name,to,type=0)=>socket.receive({status:'success',event:'SEND_CHAT',data:{name,to,type,mes:frame.data.data.mes}});
    for(const f of frames)deliver(f,'bob','someone-else');assert.equal(seen.length,0);
    for(const f of frames)deliver(f,'alice','alice');assert.equal(seen.length,0);
    for(const f of frames)deliver(f,'bob','alice',1);assert.equal(seen.length,0);
    for(const f of [...frames].reverse())deliver(f,'bob','alice');assert.equal(seen.length,1);assert.deepEqual(seen[0].sdp,big.sdp);assert.equal(seen[0].from,'bob');
    for(const f of frames)deliver(f,'bob','alice');assert.equal(seen.length,1);
    const canceled=new AbortController();canceled.abort();await assert.rejects(sendCallPacket('bob',big,canceled.signal),/kết thúc/);assert.equal(chatFrames().length,frames.length);
  }finally{off();disconnectLoginSession();}
});
