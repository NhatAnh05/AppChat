export type CallMode = 'voice' | 'video';
export type CallRequest = {to:string; mode:CallMode};
export const requestCall = (to:string, mode:CallMode) => {
  window.dispatchEvent(new CustomEvent<CallRequest>('lyra:start-call',{detail:{to,mode}}));
};
export type GroupCallRequest={room:string;mode:CallMode;members:string[]};
export const requestGroupCall=(room:string,mode:CallMode,members:string[])=>window.dispatchEvent(new CustomEvent<GroupCallRequest>('lyra:group-call',{detail:{room,mode,members}}));
// Shared lock prevents simultaneous personal and group media sessions.
let owner='';
export function claimCall(kind:string){if(owner&&owner!==kind)return false;owner=kind;return true;}
export function releaseCall(kind:string){if(owner===kind)owner='';}
