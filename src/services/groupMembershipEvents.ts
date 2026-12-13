import type { CreatedRoomMember } from './createRoomProtocol.ts';
import { confirmedRoomMemberNames } from './roomRoster.ts';
import { sameChatUser } from './serverMessage.ts';

export type GroupSnapshot = { roomMembers?: readonly CreatedRoomMember[]; roomOwner?:string; roomReportedOwner?:string; roomServerConfirmed?:boolean; roomMembersError?:string; error?:string|null };
export type GroupFilter = 'all'|'owner'|'non_owner';
export function verifiedGroupNames(snapshot?:GroupSnapshot):string[] {
  if(!snapshot || snapshot.error)return [];
  return confirmedRoomMemberNames(snapshot.roomMembers,snapshot.roomOwner??snapshot.roomReportedOwner,snapshot.roomServerConfirmed===true);
}
export function hasVerifiedGroupMembership(snapshot:GroupSnapshot|undefined,user:string):boolean {
  return verifiedGroupNames(snapshot).some(name=>sameChatUser(name,user));
}
export function canReceiveGroupMessage(snapshot:GroupSnapshot|undefined,receiver:string,sender:string):boolean {
  const names=verifiedGroupNames(snapshot);
  return names.some(n=>sameChatUser(n,receiver))&&names.some(n=>sameChatUser(n,sender));
}
/** Keep role during a pending read, but never infer ownership or membership from a directory row. */
export function verifiedGroupRole(snapshot:GroupSnapshot|undefined,user:string):'owner'|'non_owner'|'unknown' {
  const owner=snapshot?.roomOwner??snapshot?.roomReportedOwner;
  if(!owner||!verifiedGroupNames(snapshot).some(n=>sameChatUser(n,user)))return 'unknown';
  return sameChatUser(owner,user)?'owner':'non_owner';
}
export function matchesGroupFilter(role:string,filter:GroupFilter):boolean {return filter==='all'||role===filter;}
/** Session-scoped roster diffs: first complete read is a baseline, never a join event.
 * A partial read or a sender not in the roster cannot generate a membership notice.
 */
export class GroupMembershipEvents {
  private snapshots=new Map<string,Map<string,string>>();
  forget(room:string){this.snapshots.delete(room.trim().toLowerCase());}
  observe(room:string,user:string,snapshot:GroupSnapshot):string[] {
    if(!snapshot.roomServerConfirmed||snapshot.error||snapshot.roomMembersError||!snapshot.roomMembers||!verifiedGroupNames(snapshot).some(n=>sameChatUser(n,user)))return [];
    const key=room.trim().toLowerCase();
    const current=new Map(verifiedGroupNames(snapshot).map(name=>[name.trim().toLowerCase(),name]));
    const previous=this.snapshots.get(key);
    // Absence from a possibly partial roster is not proof of a leave. Do not
    // report a second join when a previously seen member merely reappears.
    this.snapshots.set(key,new Map([...(previous??new Map<string,string>()),...current]));
    if(!previous)return [];
    return [...current].filter(([id,name])=>!previous.has(id)&&!sameChatUser(user,name)).map(([,name])=>name);
  }
}
