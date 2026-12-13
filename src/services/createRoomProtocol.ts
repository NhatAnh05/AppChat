/** API 6 CREATE_ROOM — contract from chat_API.xlsx, row CREATE_ROOM. */
export type CreatedRoomMember = { id: number; name: string };
export type CreatedRoom = {
  name: string;
  user: CreatedRoomMember[];
  chatMess: unknown[];
  /** A fresh room history and roster verified the authenticated user. */
  membershipVerifiedByHistory?: true;
  owner?: string;
  alreadyMember?: boolean;
  membersError?: string;
};

export type CreateRoomResponse =
  | { status: 'success'; room: CreatedRoom }
  | { status: 'error'; message: string };

/** Frontend guardrail, not a claimed server-side length restriction. */
export const MAX_ROOM_NAME_LENGTH = 80;
export function normalizeRoomName(name: string): string {
  const normalized = name.trim();
  if (!normalized) throw new Error(name.length ? 'Vui lòng nhập tên nhóm không chỉ chứa khoảng trắng.' : 'Vui lòng nhập tên nhóm.');
  if (Array.from(normalized).length > MAX_ROOM_NAME_LENGTH) throw new Error(`Tên nhóm không được vượt quá ${MAX_ROOM_NAME_LENGTH} ký tự.`);
  if (/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/u.test(normalized)) throw new Error('Tên nhóm chứa ký tự không hợp lệ: không dùng ký tự điều khiển hoặc xuống dòng.');
  return normalized;
}

export function makeCreateRoomRequest(name: string) {
  return { action: 'onchat', data: { event: 'CREATE_ROOM', data: { name: normalizeRoomName(name) } } };
}

export function parseCreateRoomResponse(input: unknown): CreateRoomResponse | null {
  let value = input;
  if (typeof input === 'string') {
    try { value = JSON.parse(input); } catch { return null; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const frame = value as Record<string, unknown>;
  if (frame.event !== 'CREATE_ROOM') return null;
  if (frame.status === 'error') {
    return {status: 'error', message: typeof frame.mes === 'string' && frame.mes.trim()
      ? frame.mes.trim() : 'Máy chủ từ chối tạo nhóm.'};
  }
  if (frame.status !== 'success') return {status:'error',message:'Phản hồi CREATE_ROOM thiếu trạng thái hợp lệ.'};
  // An ACK with status=success is not enough to reconstruct the room. The
  // documented CREATE_ROOM response must include data.name/user/chatMess.
  // Report the specific incompatible field without printing room/member data.
  // A malformed ACK might still mean the server created the room; callers
  // must not retry automatically and risk creating duplicate rooms.
  const data = frame.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return {status:'error',message:'CREATE_ROOM: data không phải đối tượng nhóm theo chat_API.xlsx (cần name, user, chatMess). Kiểm tra phòng đã tồn tại trước khi thử lại.'};
  }
  const outer = data as Record<string, unknown>;
  const nested = [outer.room, outer.data].filter((v): v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v));
  const sources = [outer,...nested];
  const names=sources.filter(v=>Object.hasOwn(v,'name')).map(v=>v.name);
  const pick=(keys:string[])=>{const values=sources.flatMap(v=>keys.filter(k=>Object.hasOwn(v,k)).map(k=>v[k]));return values.length===1?values[0]:undefined;};
  const room={name:names.length && names.every(v=>typeof v==='string' && v.trim().toLowerCase()===String(names[0]).trim().toLowerCase())?names[0]:undefined,
    user:pick(['user','userList']),chatMess:pick(['chatMess','chatData'])};
  if (typeof room.name !== 'string' || !room.name.trim()) {
    return {status:'error',message:'CREATE_ROOM: thiếu data.name (tên nhóm dạng chuỗi) trong phản hồi máy chủ. Kiểm tra phòng đã tồn tại trước khi thử lại.'};
  }
  if (!Array.isArray(room.user)) {
    return {status:'error',message:'CREATE_ROOM: data.user phải là mảng thành viên theo chat_API.xlsx. Kiểm tra phòng đã tồn tại trước khi thử lại.'};
  }
  if (!Array.isArray(room.chatMess)) {
    return {status:'error',message:'CREATE_ROOM: data.chatMess phải là mảng tin nhắn theo chat_API.xlsx. Kiểm tra phòng đã tồn tại trước khi thử lại.'};
  }
  const members: CreatedRoomMember[] = [];
  for (const [index, item] of room.user.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {status:'error',message:`CREATE_ROOM: data.user[${index}] phải là đối tượng thành viên {id, name}.`};
    }
    const member = item as Record<string, unknown>;
    const id=typeof member.id==='string' && /^\d+$/.test(member.id)?Number(member.id):member.id;
    if (!Number.isSafeInteger(id)) {
      return {status:'error',message:`CREATE_ROOM: data.user[${index}].id phải là số nguyên theo chat_API.xlsx.`};
    }
    if (typeof member.name !== 'string' || !member.name.trim()) {
      return {status:'error',message:`CREATE_ROOM: data.user[${index}].name phải là tên thành viên dạng chuỗi.`};
    }
    const name=member.name.trim();
    if(members.some(m=>m.id===id&&m.name.toLowerCase()!==name.toLowerCase()))return {status:'error',message:'CREATE_ROOM: danh sách thành viên mâu thuẫn.'};
    if(members.some(m=>m.name.toLowerCase()===name.toLowerCase()))continue;
    members.push({id: id as number, name});
  }
  const owners=sources.flatMap(v=>typeof v.own==='string'&&v.own.trim()?[v.own.trim()]:[]);
  const owner=owners.length&&owners.every(v=>v.toLowerCase()===owners[0].toLowerCase())?owners[0]:undefined;
  return {status:'success',room:{name:room.name.trim(),user:members,chatMess:room.chatMess,...(owner?{owner}:{})}};
}
