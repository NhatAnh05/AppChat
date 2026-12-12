/** Adapter for the AUTHORITATIVE chat backend, not an independent room database.
 * Wire handleGroupDisband into the authenticated WebSocket router. The repository
 * must use the same DB/transactions as CREATE_ROOM/JOIN_ROOM/SEND_CHAT/history.
 * See docs/CLOUDINARY-DISBAND.md for the exact repository contract.
 */
export const DISBAND_EVENT='GROUP_DISBAND';
export const DISBANDED_EVENT='GROUP_DISBANDED';
class Rejected extends Error {}
const validName=v=>typeof v==='string'&&v.trim()===v&&v.length>=1&&v.length<=80&&!/[\x00-\x1f\x7f]/.test(v);
const validRequest=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
export async function handleGroupDisband({actorId,payload,repository}){
 const name=payload?.name,requestId=payload?.requestId;
 const reply=(status,mes,data={})=>({event:DISBAND_EVENT,status,...(mes?{mes}:{}),data:{name:typeof name==='string'?name:'',requestId:typeof requestId==='string'?requestId:'',...data}});
 if(typeof actorId!=='string'||!actorId.trim())return reply('error','Authentication required');
 if(!validName(name)||!validRequest(requestId))return reply('error','Invalid request');
 try{
  const receipt=await repository.transaction(async tx=>{
   // Serialize receipt-key lookup/insert even if the room was already deleted.
   const previous=await tx.findReceiptForUpdate(actorId,requestId);
   if(previous){if(previous.requestName!==name)throw new Rejected('Request ID already used');return previous;}
   const room=await tx.findRoomForUpdate(name);
   if(!room||room.deleted)throw new Rejected('Room not found');
   if(room.ownerId!==actorId)throw new Rejected('Forbidden: only the owner may disband the group');
   if(typeof room.id!=='string'||!validName(room.name)||!Array.isArray(room.memberIds))throw new Error('Invalid authoritative room');
   const memberIds=[...new Set([actorId,...room.memberIds])];
   // Must atomically revoke membership and deny history/send/join; keep tombstone.
   await tx.markRoomDisbanded(room.id,actorId);
   const saved={requestName:name,name:room.name,roomId:room.id};
   await tx.saveReceipt(actorId,requestId,saved);
   // Transactional outbox, delivered only after commit to former members.
   await tx.enqueueOutbox({recipientIds:memberIds,frame:{event:DISBANDED_EVENT,status:'success',data:{name:room.name,deleted:true}}});
   return saved;
  });
  return reply('success',undefined,{name:receipt.name,deleted:true});
 }catch(error){return reply('error',error instanceof Rejected?error.message:'Disband failed; no confirmed deletion');}
}
