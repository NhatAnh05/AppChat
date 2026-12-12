import { websocketService } from './websocket.ts';
import { sendPersonalCallSignal } from './peopleChatService.ts';
import { parseServerChatMessage, sameChatUser } from './serverMessage.ts';
export const CALL_PREFIX='LYRA_CALL_V1:';
export function isCallPacket(text:string){return text.startsWith(CALL_PREFIX);}
export function sendCallPacket(to:string, data:Record<string,unknown>){
  const at=Date.now();
  return sendPersonalCallSignal(to,CALL_PREFIX+JSON.stringify({...data,at}),at+30_000);
}
export function subscribeCallPackets(user:string, callback:(data:Record<string,unknown>)=>void){
 return websocketService.on('SEND_CHAT',frame=>{
  const row=parseServerChatMessage(frame.data);
  if(frame.status==='error'||!row||row.type!==0||!sameChatUser(row.to,user)||sameChatUser(row.name,user)||!isCallPacket(row.mes))return;
  try{const p=JSON.parse(row.mes.slice(CALL_PREFIX.length));if(!p||typeof p.callId!=='string'||typeof p.at!=='number'||Math.abs(Date.now()-p.at)>120000||!['invite','preparing','accept','reject','hangup','offer','answer','ice','group-invite','group-query','group-join','group-roster','group-leave','group-end','group-offer','group-answer','group-ice'].includes(p.type))return;
  if(p.type==='invite'&&!['voice','video'].includes(p.mode))return;
  callback({...p,from:row.name,type:p.type==='invite'?'incoming':p.type});}catch{/* invalid packet */}
 });
}
