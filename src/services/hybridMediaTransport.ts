import { websocketService } from './websocket.ts';
import { sendCallPacket, CALL_PREFIX } from './callTransport.ts';
import { parseServerChatMessage,sameChatUser } from './serverMessage.ts';
import { currentSessionSignal,assertCurrentSession } from './sessionScope.ts';
import { readPeerMedia,readPeerMediaForRequester,storePeerMedia } from './hybridMediaCache.ts';
import { validPeerRef,sha256,hasCurrentRoomMediaMembers,type PeerMediaRef } from './hybridMediaProtocol.ts';
import { verifiedMediaRoomMembers } from './groupMediaRoster.ts';
import { clientId } from '../utils/clientId.ts';
const CHUNK=16*1024, TIMEOUT=120_000;
const RTC_CONFIG:RTCConfiguration={iceServers:[{urls:'stun:stun.l.google.com:19302'}]};
type Packet={type:'media-offer'|'media-answer'|'media-deny';transferId:string;ref?:PeerMediaRef;sdp?:string;at:number};
function parsePacket(text:string):Packet|null {
 if(!text.startsWith(CALL_PREFIX)||text.length>10000)return null;
 try{const p=JSON.parse(text.slice(CALL_PREFIX.length)) as Packet;if(!p||!['media-offer','media-answer','media-deny'].includes(p.type)||typeof p.transferId!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(p.transferId)||typeof p.at!=='number'||!Number.isFinite(p.at)||Math.abs(Date.now()-p.at)>TIMEOUT)return null;
 if(p.type==='media-offer'&&!validPeerRef(p.ref))return null;
 if(p.type!=='media-deny'&&(typeof p.sdp!=='string'||p.sdp.length>8500||!p.sdp.startsWith('v=0')))return null;return p;}catch{return null;}
}
function listen(user:string,fn:(packet:Packet,from:string)=>void){return websocketService.on('SEND_CHAT',frame=>{const r=parseServerChatMessage(frame.data);if(frame.status==='error'||!r||r.type!==0||!sameChatUser(r.to,user)||sameChatUser(r.name,user))return;const p=parsePacket(r.mes);if(p)fn(p,r.name);});}
async function signal(to:string,packet:Omit<Packet,'at'>){const text=CALL_PREFIX+JSON.stringify({...packet,at:Date.now()});if(text.length>10000)throw new Error('SDP vượt giới hạn API chat.');try{await sendCallPacket(to,packet);}catch(error){if(!(error instanceof Error)||error.message!=='Chưa nhận được xác nhận từ máy chủ.')throw error;/* Remote answer, not an ACK, proves signaling delivery. */}}
async function gather(pc:RTCPeerConnection,description:RTCSessionDescriptionInit,abort:AbortSignal):Promise<string>{
 abort.throwIfAborted();await pc.setLocalDescription(description);
 if(pc.iceGatheringState!=='complete')await new Promise<void>((resolve,reject)=>{const cleanup=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',change);abort.removeEventListener('abort',cancel);};const change=()=>{if(pc.iceGatheringState==='complete'){cleanup();resolve();}};const cancel=()=>{cleanup();reject(new Error('Đã hủy kết nối P2P.'));};const timer=setTimeout(()=>{cleanup();resolve();},8000);pc.addEventListener('icegatheringstatechange',change);abort.addEventListener('abort',cancel,{once:true});if(abort.aborted)cancel();else change();});
 abort.throwIfAborted();const sdp=pc.localDescription?.sdp;if(!sdp)throw new Error('Không tạo được SDP.');return sdp;
}
async function sendBytes(channel:RTCDataChannel,blob:Blob,abort:AbortSignal){
 const bytes=await blob.arrayBuffer();for(let i=0;i<bytes.byteLength;i+=CHUNK){abort.throwIfAborted();while(channel.bufferedAmount>256*1024){await new Promise(r=>setTimeout(r,25));abort.throwIfAborted();if(channel.readyState!=='open')throw new Error('P2P đã ngắt.');}channel.send(bytes.slice(i,i+CHUNK));}channel.send('done');
}
/** Serve only previously selected files to their original authorized recipients. No new file access. */
export function startHybridMediaResponder(user:string,session=currentSessionSignal()):()=>void{
 const active=new Map<string,AbortController>();
 const unsubscribe=listen(user,(p,from)=>{if(p.type!=='media-offer'||!p.ref||!sameChatUser(p.ref.owner,user)||(p.ref.scope!=='room'&&!sameChatUser(p.ref.peer,from))||active.has(p.transferId))return;
 if(active.size>=3){void signal(from,{type:'media-deny',transferId:p.transferId}).catch(()=>{});return;}
 const ref=p.ref,controller=new AbortController();active.set(p.transferId,controller);const abort=AbortSignal.any([session,controller.signal]);let pc:RTCPeerConnection|undefined;
 const close=()=>{controller.abort();pc?.close();active.delete(p.transferId);clearTimeout(timer);};const timer=setTimeout(close,TIMEOUT);abort.addEventListener('abort',()=>{pc?.close();active.delete(p.transferId);clearTimeout(timer);},{once:true});
 void (async()=>{try{const blob=await readPeerMediaForRequester(user,from,ref,session);abort.throwIfAborted();
 if(ref.scope==='room'&&blob){const members=await verifiedMediaRoomMembers(ref.peer,user,session);abort.throwIfAborted();if(!hasCurrentRoomMediaMembers(ref,from,members))throw new Error('Không còn quyền nhận tệp nhóm.');}
 if(!blob){await signal(from,{type:'media-deny',transferId:p.transferId});close();return;}pc=new RTCPeerConnection(RTC_CONFIG);pc.onconnectionstatechange=()=>{if(pc?.connectionState==='failed')close();};let accepted=false;
 pc.ondatachannel=event=>{const ch=event.channel;if(accepted||ch.label!=='lyra-media-v1'){ch.close();return;}accepted=true;ch.onopen=()=>{void sendBytes(ch,blob,abort).catch(close);};ch.onmessage=e=>{if(e.data==='verified')close();};ch.onerror=close;ch.onclose=close;};
 await pc.setRemoteDescription({type:'offer',sdp:p.sdp!});const sdp=await gather(pc,await pc.createAnswer(),abort);await signal(from,{type:'media-answer',transferId:p.transferId,sdp});}catch{if(!abort.aborted)void signal(from,{type:'media-deny',transferId:p.transferId}).catch(()=>{});close();}})();});
 return ()=>{unsubscribe();for(const c of active.values())c.abort();active.clear();};
}
/** Receiver requests original bytes when opening a P2P attachment; persist only after hash check. */
export async function fetchPeerMedia(user:string,ref:PeerMediaRef,session=currentSessionSignal(),onProgress?:(percent:number)=>void, cancellation?:AbortSignal):Promise<Blob>{
 cancellation?.throwIfAborted();const cached=await readPeerMedia(user,ref,session);cancellation?.throwIfAborted();if(cached)return cached;
 assertCurrentSession(session);if(ref.scope!=='room'&&!sameChatUser(ref.peer,user))throw new Error('Tệp gốc không còn trên thiết bị này.');if(sameChatUser(ref.owner,user))throw new Error('Tệp gốc không còn trên thiết bị này.');
 if(ref.scope==='room'){const members=await verifiedMediaRoomMembers(ref.peer,user,session);cancellation?.throwIfAborted();assertCurrentSession(session);if(!hasCurrentRoomMediaMembers(ref,user,members))throw new Error('Không còn quyền nhận tệp nhóm hoặc người gửi đã rời nhóm.');}
 if(typeof RTCPeerConnection==='undefined')throw new Error('Trình duyệt không hỗ trợ WebRTC.');
 const pc=new RTCPeerConnection(RTC_CONFIG),ch=pc.createDataChannel('lyra-media-v1',{ordered:true});ch.binaryType='arraybuffer';const id=clientId(),controller=new AbortController(),abort=AbortSignal.any([session,controller.signal,...(cancellation?[cancellation]:[])]);
 return new Promise<Blob>((resolve,reject)=>{let done=false,finishing=false,received=0;const chunks:ArrayBuffer[]=[];
 const finish=(error?:Error,blob?:Blob)=>{if(done)return;done=true;clearTimeout(timer);off();abort.removeEventListener('abort',cancel);controller.abort();ch.close();pc.close();if(error)reject(error);else resolve(blob!);};
 const cancel=()=>finish(new Error('Đã hủy nhận tệp.'));const timer=setTimeout(()=>finish(new Error('Hết thời gian chờ. Người gửi cần online trên thiết bị có tệp; mạng có thể cần TURN.')),TIMEOUT);
 const off=listen(user,(p,from)=>{if(p.transferId!==id||!sameChatUser(from,ref.owner))return;if(p.type==='media-deny')finish(new Error('Người gửi không còn tệp gốc, bạn không có quyền nhận hoặc đang quá nhiều lượt truyền. Hãy thử lại.'));if(p.type==='media-answer'&&pc.signalingState==='have-local-offer')void pc.setRemoteDescription({type:'answer',sdp:p.sdp!}).catch(()=>finish(new Error('Không thiết lập được kết nối P2P.')));});
 abort.addEventListener('abort',cancel,{once:true});if(abort.aborted){cancel();return;}
 pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')finish(new Error('Không kết nối P2P được qua mạng hiện tại.'));};ch.onerror=()=>finish(new Error('Lỗi kênh truyền tệp.'));ch.onclose=()=>{if(!finishing)finish(new Error('Kênh truyền đã đóng trước khi đủ dữ liệu.'));};
 ch.onmessage=e=>{if(done||finishing)return;if(e.data==='done'){finishing=true;void(async()=>{try{if(received!==ref.size)throw new Error('Tệp nhận thiếu dữ liệu.');const blob=new Blob(chunks,{type:ref.mime});if(await sha256(await blob.arrayBuffer())!==ref.sha256)throw new Error('Tệp không khớp SHA-256.');abort.throwIfAborted();await storePeerMedia(user,ref,blob,session);abort.throwIfAborted();if(ch.readyState==='open')ch.send('verified');onProgress?.(100);finish(undefined,blob);}catch(error){finish(error instanceof Error?error:new Error('Không xác minh được tệp.'));}})();return;}
 if(!(e.data instanceof ArrayBuffer)||e.data.byteLength===0||e.data.byteLength>CHUNK||received+e.data.byteLength>ref.size){finish(new Error('Dữ liệu P2P vượt giới hạn.'));return;}received+=e.data.byteLength;chunks.push(e.data);onProgress?.(Math.min(99,Math.floor(received/ref.size*100)));};
 void(async()=>{try{const sdp=await gather(pc,await pc.createOffer(),abort);await signal(ref.owner,{type:'media-offer',transferId:id,ref,sdp});}catch(error){finish(error instanceof Error?error:new Error('Không gửi được yêu cầu P2P.'));}})();
 });
}
