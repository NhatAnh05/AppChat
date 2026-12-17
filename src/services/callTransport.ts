import { websocketService } from './websocket.ts';
import { sendPersonalCallSignal } from './peopleChatService.ts';
import { parseServerChatMessage, sameChatUser } from './serverMessage.ts';
import { clientId } from '../utils/clientId.ts';
import { CALL_PREFIX, encodeCallFrames, createCallFrameDecoder } from './callSdpTransport.ts';
export { CALL_PREFIX };
export function isCallPacket(text:string){return text.startsWith(CALL_PREFIX);}
export async function sendCallPacket(to:string, data:Record<string,unknown>, signal?:AbortSignal){
  const at=Date.now();
  const frames=encodeCallFrames(data,at,clientId());
  for(const frame of frames){
    if(signal?.aborted)throw new Error('Cuộc gọi đã kết thúc.');
    try{await sendPersonalCallSignal(to,frame,at+30_000,signal);}
    catch(error){
      // A missing sender ACK does not prove failure: the teacher forwards to
      // the recipient. Never retransmit a fragment or candidate automatically.
      if(!(error instanceof Error)||error.message!=='Chưa nhận được xác nhận từ máy chủ.')throw error;
    }
  }
}
export function subscribeCallPackets(user:string, callback:(data:Record<string,unknown>)=>void){
 const decode=createCallFrameDecoder();
 return websocketService.on('SEND_CHAT',frame=>{
  const row=parseServerChatMessage(frame.data);
  if(frame.status==='error'||!row||row.type!==0||!sameChatUser(row.to,user)||sameChatUser(row.name,user)||!isCallPacket(row.mes))return;
  const p=decode(row.name,row.mes);
  if(!p||!['invite','preparing','accept','reject','hangup','offer','answer','ice','group-invite','group-query','group-join','group-roster','group-leave','group-end','group-offer','group-answer','group-ice'].includes(String(p.type)))return;
  if(p.type==='invite'&&!['voice','video'].includes(String(p.mode)))return;
  if(['offer','answer'].includes(String(p.type))){const sdp=p.sdp as RTCSessionDescriptionInit|undefined;if(!sdp||sdp.type!==p.type||typeof sdp.sdp!=='string'||!sdp.sdp)return;}
  callback({...p,from:row.name,type:p.type==='invite'?'incoming':p.type});
 });
}
