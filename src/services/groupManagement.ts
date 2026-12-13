/**
 * Các hàm thuần phục vụ giao diện nhóm.
 * Không tự nhận người dùng là thành viên nếu máy chủ chưa xác nhận.
 */
import type { ContactEntry } from '../types/contact.ts';
import type { CreatedRoom } from './createRoomProtocol.ts';

export function sameGroupName(first: string, second: string): boolean {
  return first.trim().toLocaleLowerCase('vi') === second.trim().toLocaleLowerCase('vi');
}

export function makeGroupContact(room: Pick<CreatedRoom, 'name'>): ContactEntry {
  const name = room.name.trim();
  return {
    id: name,
    name,
    initials: name.slice(0, 2).toLocaleUpperCase('vi'),
    color: '#428d83',
    detail: 'Nhóm trò chuyện',
  };
}

/** Để tìm nhanh theo tên tiếng Việt, kể cả khi người dùng gõ không dấu. */
export function normalizeGroupSearch(keyword: string): string {
  return keyword
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLocaleLowerCase('vi');
}

/** Search names returned by GET_USER_LIST. This is not a global group directory. */
export function matchingGroupNames(
  names: readonly string[],
  keyword: string,
  alreadyListed: readonly string[] = [],
  limit = 20,
): string[] {
  const search = normalizeGroupSearch(keyword);
  if (!search) return [];
  const existing = new Set(alreadyListed.map(name => normalizeGroupSearch(name)));
  const matches = new Map<string, string>();
  for (const name of names) {
    const normalized = normalizeGroupSearch(name);
    if (!normalized || !normalized.includes(search) || existing.has(normalized) || matches.has(normalized)) continue;
    matches.set(normalized, name.trim());
    if (matches.size >= limit) break;
  }
  return [...matches.values()];
}

export function filterAndSortGroups(
  groups: readonly ContactEntry[],
  keyword: string,
  ascending = true,
): ContactEntry[] {
  const search = normalizeGroupSearch(keyword);
  return groups
    .filter(group => normalizeGroupSearch(group.name).includes(search))
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'vi', { sensitivity: 'base' }) * (ascending ? 1 : -1));
}

/** API JOIN_ROOM nhận tên nhóm; không có đường dẫn mời riêng từ backend. */
export function makeGroupShareText(roomName: string): string {
  return `Mời bạn vào nhóm "${roomName.trim()}" trên LyraChat. Mở mục Nhóm → Tham gia nhóm và nhập đúng tên nhóm này.`;
}

/** Đưa thông báo API kỹ thuật về tiếng Việt, nhưng giữ nguyên lỗi chưa biết. */
export function readableGroupError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/room exist or error|already exist|room already exists/i.test(message)) {
    return 'Tên nhóm đã tồn tại hoặc máy chủ không cho phép tạo nhóm này. Hãy thử tên khác.';
  }
  if (/room not found|room does not exist/i.test(message)) {
    return 'Không tìm thấy nhóm. Hãy kiểm tra chính xác tên nhóm rồi thử lại.';
  }
  if (/room owner|owner cannot leave|you are owner/i.test(message)) {
    return 'Máy chủ không cho phép chủ phòng rời nhóm này.';
  }
  if (/not in (this |the )?room|you not in room|not a member|not member|chưa là thành viên/i.test(message)) {
    return 'Tài khoản hiện tại chưa là thành viên của nhóm.';
  }
  return message || 'Thao tác nhóm chưa thực hiện được. Vui lòng thử lại.';
}

/** Server ownership metadata is informational, not an authorization token. */
export function groupOwnership(currentUser:string, history?: {roomOwner?:string;roomReportedOwner?:string;loading:boolean;error:string|null}): 'owner'|'non_owner'|'unknown' {
  if(!currentUser.trim() || !history || history.loading || history.error) return 'unknown';
  const owner=history.roomOwner ?? history.roomReportedOwner;
  if(!owner?.trim()) return 'unknown';
  return sameGroupName(owner,currentUser)?'owner':'non_owner';
}
export function assertGroupCanLeave(currentUser:string, owner?:string):void {
  const role=groupOwnership(currentUser,{roomReportedOwner:owner,loading:false,error:null});
  if(role==='owner') throw new Error('Bạn là trưởng nhóm. Chỉ có thể giải tán nhóm khi máy chủ hỗ trợ.');
  if(role==='unknown') throw new Error('Chưa xác minh được trưởng nhóm từ máy chủ. Không thể rời nhóm lúc này.');
}

/** A recently acknowledged membership may not yet be visible in GET_USER_LIST.
 * Keep only explicit mutations for a bounded grace period, not arbitrary local rooms. */
export type RecentMembership = {contact:ContactEntry;joined:boolean;until:number};
export function mergeRecentMembership(server:ContactEntry[], recent:Map<string,RecentMembership>, now=Date.now()):ContactEntry[] {
  const groups=[...server];
  for(const [key,change] of recent){
    const index=groups.findIndex(g=>sameGroupName(g.id,change.contact.id));
    if((index>=0)===change.joined || now>=change.until){recent.delete(key);continue;}
    if(change.joined)groups.push(change.contact);
    else if(index>=0)groups.splice(index,1);
  }
  return groups;
}

export function rememberMembership(recent:Map<string,RecentMembership>,contact:ContactEntry,joined:boolean,now=Date.now()):void {
  recent.set(contact.id.trim().toLowerCase(),{contact,joined,until:now+60_000});
}
