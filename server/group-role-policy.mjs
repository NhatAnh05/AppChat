/** Reference domain policy for integration into the authoritative chat backend.
 * NOT an HTTP/WS endpoint. Never expose these functions to untrusted state or actor IDs.
 * The calling server must authenticate, load and lock the room, apply the command,
 * persist atomically, enforce membership on all reads/sends and publish invalidations.
 */
const ranks = Object.freeze({member:0,deputy:1,co_owner:2,owner:3});
const validId = id => typeof id === 'string' && id.length > 0 && id.trim() === id;
function deny(code) { throw Object.assign(new Error(code),{code}); }
function requireId(id) { if (!validId(id)) deny('INVALID_ID'); }
export function createGroupPolicy(roomId, creatorId) {
  requireId(roomId); requireId(creatorId);
  return {roomId, revision:0, approvalRequired:false, deleted:false, members:[{id:creatorId,role:'owner'}], pending:[]};
}
function validateState(state) {
  if (!state || !validId(state.roomId) || !Number.isSafeInteger(state.revision) || state.revision<0 || typeof state.deleted!=='boolean' || typeof state.approvalRequired!=='boolean' || !Array.isArray(state.members) || !Array.isArray(state.pending)) deny('INVALID_STATE');
  const ids=new Set();
  for(const member of state.members){if(!validId(member?.id)||!Object.hasOwn(ranks,member.role)||ids.has(member.id))deny('INVALID_STATE');ids.add(member.id);}
  for(const id of state.pending){if(!validId(id)||ids.has(id))deny('INVALID_STATE');ids.add(id);}
  if(state.deleted ? state.members.length!==0||state.pending.length!==0 : state.members.filter(m=>m.role==='owner').length!==1)deny('INVALID_STATE');
}
export function canAccessGroup(state, authenticatedUserId) {
  validateState(state);
  return !state.deleted && state.members.some(m=>m.id===authenticatedUserId);
}
/** Membership/administration mutation; actor comes from server session, never request body.
 * expectedRevision must match a freshly loaded locked state. User IDs must be stable
 * server IDs and exist in the account store before this function is called.
 */
export function applyGroupCommand(state, authenticatedUserId, command) {
  validateState(state); requireId(authenticatedUserId);
  if(state.deleted)deny('GROUP_DELETED');
  if(!command || command.roomId!==state.roomId)deny('WRONG_GROUP');
  if(command.expectedRevision!==state.revision)deny('REVISION_CONFLICT');
  if(state.revision===Number.MAX_SAFE_INTEGER)deny('REVISION_EXHAUSTED');
  const next=structuredClone(state);
  const actor=next.members.find(m=>m.id===authenticatedUserId);
  const requireRank=rank=>{if(!actor||ranks[actor.role]<rank)deny('FORBIDDEN');};
  const targetLower=()=>{requireId(command.targetId);const target=next.members.find(m=>m.id===command.targetId);if(!target)deny('NOT_MEMBER');if(!actor||ranks[target.role]>=ranks[actor.role])deny('FORBIDDEN');return target;};
  switch(command.type){
    case 'join':
      if(actor||next.pending.includes(authenticatedUserId)) return next;
      if(next.approvalRequired) next.pending.push(authenticatedUserId);
      else next.members.push({id:authenticatedUserId,role:'member'});
      break;
    case 'cancel_join':
      if(!next.pending.includes(authenticatedUserId))deny('NOT_PENDING');
      next.pending=next.pending.filter(id=>id!==authenticatedUserId);break;
    case 'leave':
      requireRank(0);if(actor.role==='owner')deny('TRANSFER_REQUIRED');
      next.members=next.members.filter(m=>m.id!==authenticatedUserId);break;
    case 'set_approval':
      requireRank(3);if(typeof command.enabled!=='boolean')deny('INVALID_APPROVAL');
      next.approvalRequired=command.enabled;break;
    case 'approve': case 'reject':
      requireRank(1);requireId(command.targetId);
      if(!next.pending.includes(command.targetId))deny('NOT_PENDING');
      next.pending=next.pending.filter(id=>id!==command.targetId);
      if(command.type==='approve')next.members.push({id:command.targetId,role:'member'});break;
    case 'set_role': {
      requireRank(2);const target=targetLower();
      if(!['member','deputy','co_owner'].includes(command.role)||ranks[command.role]>=ranks[actor.role])deny('FORBIDDEN');
      target.role=command.role;break;
    }
    case 'transfer_owner': {
      requireRank(3);const target=targetLower();target.role='owner';actor.role='co_owner';break;
    }
    case 'kick': {
      requireRank(1);const target=targetLower();next.members=next.members.filter(m=>m.id!==target.id);break;
    }
    case 'delete':
      requireRank(3);next.deleted=true;next.members=[];next.pending=[];break;
    default: deny('UNKNOWN_COMMAND');
  }
  next.revision++;validateState(next);return next;
}
