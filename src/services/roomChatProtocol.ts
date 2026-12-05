/** Group chat protocol. Request/response shapes from chat_API.xlsx (JOIN/OUT/HISTORY/SEND_CHAT room). */
import { decodeChatContent, encodeChatContent } from './chatContentCodec.ts';
import type { ChatMessage } from '../types/chat.ts';
import { normalizeRoomName, type CreatedRoom, type CreatedRoomMember, parseCreateRoomResponse } from './createRoomProtocol.ts';
import { parseServerChatMessage, parseSendAcknowledgement } from './serverMessage.ts';
import { CHAT_HISTORY_EVENT, ROOM_HISTORY_EVENT } from './chatApiEvents.ts';
import { preferExcelApi } from './apiCompatibility.ts';

export { normalizeRoomName };
/** Local-only namespace; transport requests continue using the raw server room name. */
export const roomChatId = (name:string):string => `room:${normalizeRoomName(name)}`;
export const roomNameFromChatId = (id:string):string => id.startsWith('room:')?id.slice(5):id;
export type RoomDetails = CreatedRoom;
// The history read can succeed independently of optional/invalid roster metadata.
// JOIN/CREATE remain strict, and a missing roster never grants membership.
export type RoomHistoryDetails = Omit<CreatedRoom, 'user'> & {user?: CreatedRoomMember[]; owner?: string; reportedOwner?: string};
export type RoomHistoryFailure = {status:'error';message:string;diagnostic:RoomHistoryDiagnostic;members?:CreatedRoomMember[];rowsShape?:RoomHistoryDiagnostic};
export type RoomHistoryDiagnostic = 'room-history-fallback' | 'room-history-ok' | 'room-history-name' | 'room-history-data' | 'room-history-rows' | 'room-history-row-scope' | 'room-history-row-invalid' | 'room-history-members' | 'room-history-rejected' | 'room-history-timeout' | 'room-history-rows-missing' | 'room-history-rows-null' | 'room-history-rows-string' | 'room-history-rows-object' | 'room-history-rows-other';
export type RoomResult = {status:'success'; room:RoomDetails} | {status:'error'; message:string};
export type LeaveResult = {status:'success'} | {status:'error'; message:string};

export function makeRoomRequest(event:'JOIN_ROOM'|'OUT_ROOM', name:string) {
  return {action:'onchat', data:{event, data:{name:normalizeRoomName(name)}}};
}
export function makeRoomHistoryRequest(name:string, page:number) {
  if (!Number.isInteger(page) || page < 1) throw new Error('Trang lịch sử phải là số nguyên dương.');
  return {action:'onchat', data:{event:preferExcelApi()?CHAT_HISTORY_EVENT:ROOM_HISTORY_EVENT, data:{name:normalizeRoomName(name),page}}};
}
export function makeRoomMessageRequest(name:string, content:string) {
  if (!content.trim()) throw new Error('Nhập nội dung tin nhắn nhóm.');
  const mes = encodeChatContent(content.trim());
  if(mes.length>10000)throw new Error("Nội dung vượt giới hạn API 10000 ký tự sau mã hóa.");
  return {action:'onchat',data:{event:'SEND_CHAT',data:{type:'room',to:normalizeRoomName(name),mes}}};
}
function record(value:unknown): Record<string,unknown>|null {
  return value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
}
function parseFrame(input:unknown, event:string):Record<string,unknown>|null {
  let value=input;
  if(typeof value==='string') {try{value=JSON.parse(value)}catch{return null}}
  const outer=record(value); if(!outer)return null;
  const frame=outer.event===event ? outer : record(outer.data)?.event===event ? record(outer.data) : null;
  return frame;
}
function parseMembers(value:unknown):CreatedRoomMember[]|null {
  if(!Array.isArray(value))return null;
  const members:CreatedRoomMember[]=[];
  for(const item of value){const member=record(item);if(!member||typeof member.name!=='string'||!member.name.trim())return null;
    const id=typeof member.id==='number'?member.id:typeof member.id==='string'&&/^\d+$/.test(member.id)?Number(member.id):NaN;
    if(!Number.isSafeInteger(id))return null;
    const name=member.name.trim();
    const existing=members.find(m=>m.id===id||m.name.toLowerCase()===name.toLowerCase());
    if(existing){if(existing.id!==id||existing.name.toLowerCase()!==name.toLowerCase())return null;continue;}
    members.push({id,name});}
  return members;
}
function parseRoom(value:unknown):RoomDetails|null {
  const outer=record(value);
  const data=outer && !('name' in outer) ? record(outer.data) : outer;
  if(!data || typeof data.name!=='string'||!data.name.trim()||!Array.isArray(data.chatMess))return null;
  const user=parseMembers(data.user);if(!user)return null;
  return {name:data.name.trim(),user,chatMess:data.chatMess};
}
export function parseJoinRoomResponse(input:unknown):RoomResult|null {
  const frame=parseFrame(input,'JOIN_ROOM');if(!frame)return null;
  if(frame.status==='error')return {status:'error',message:typeof frame.mes==='string'?frame.mes:'Không thể tham gia nhóm.'};
  if(frame.status!=='success')return {status:'error',message:'Máy chủ chưa xác nhận tham gia nhóm.'};
  const room=parseRoom(frame.data);return room?{status:'success',room}:{status:'error',message:'Dữ liệu nhóm không hợp lệ.'};
}
export function parseLeaveRoomResponse(input:unknown):LeaveResult|null {
  const frame=parseFrame(input,'OUT_ROOM');if(!frame)return null;
  if(frame.status==='error')return {status:'error',message:typeof frame.mes==='string'?frame.mes:'Không thể rời nhóm.'};
  if(frame.status!=='success'||typeof record(frame.data)?.mes!=='string')return {status:'error',message:'Máy chủ chưa xác nhận rời nhóm.'};
  return {status:'success'};
}
export function mapRoomMessage(value:unknown, roomName:string):ChatMessage|null {
  const parsed=parseServerChatMessage(value);
  if(!parsed||parsed.type!==1||parsed.to.trim().toLowerCase()!==roomName.trim().toLowerCase())return null;
  const timestamp=parsed.createAt??new Date().toISOString();
  return {id:String(parsed.id??`live:${crypto.randomUUID()}`),chatId:roomChatId(roomName),senderId:parsed.name,senderName:parsed.name,
    recipientId:parsed.to,recipientName:parsed.to,content:decodeChatContent(parsed.mes),createdAt:timestamp,type:1};
}
// Compatibility for explicit JSON array encodings only; never infer empty history.
export function normalizeRoomHistoryRows(value:unknown):unknown[]|null {
  if(Array.isArray(value))return value;
  if(typeof value==='string'&&value.length<=2_000_000){try{const parsed:unknown=JSON.parse(value);return Array.isArray(parsed)?parsed:null;}catch{return null;}}
  const wrapper=record(value);
  if(wrapper&&Object.keys(wrapper).length===1&&Array.isArray(wrapper.data))return wrapper.data;
  return null;
}
// Explicit, bounded compatibility for alternate field names and one nested data
// object. Never convert a missing field to [] or accept a conflicting room name.
const historyFields=['chatData','chatMess','chatMessages','chatMessage','chat_mess','messages','chatMes','chat','history','messageList'] as const;
const rosterFields=['userList','user','users','members'] as const;
/** A named room can be nested in a room/data envelope; keep sibling fields.
 * Conflicting room identities or duplicate field sources are rejected. */
export function roomHistoryPayload(value:unknown,depth=0):Record<string,unknown>|null {
  const outer=record(value);if(!outer)return null;
  const room=record(outer.room);const nested=record(outer.data);
  if(!room && !nested)return outer;
  const candidates=[outer,...(room?[room]:[]),...(nested?[nested]:[])];
  const named=candidates.filter(source=>Object.hasOwn(source,'name'));
  if(!named.length){
    // Preserve a pure transport wrapper, but do not discard sibling payloads.
    if(depth<2 && nested && Object.keys(outer).length===1 && record(nested.data))return roomHistoryPayload(nested,depth+1);
    return outer;
  }
  const name=named[0].name;
  if(typeof name!=='string'||named.some(source=>typeof source.name!=='string'||source.name.trim().toLowerCase()!==name.trim().toLowerCase()))return null;
  const fields=[...historyFields,...rosterFields,'own'];
  const merged:Record<string,unknown>={name};
  for(const source of candidates)for(const key of fields)if(Object.hasOwn(source,key)){
    if(Object.hasOwn(merged,key)){
      if(key==='own' || (rosterFields as readonly string[]).includes(key)){merged[key]=null;continue;}
      return null;
    }
    merged[key]=source[key];
  }
  return merged;
}
export function readRoomHistoryFields(data:Record<string,unknown>):{rows:unknown;user:unknown;conflict:boolean} {
  const nested=record(data.data);
  if(nested && 'name' in nested && (typeof nested.name!=='string'||typeof data.name!=='string'||nested.name.trim().toLowerCase()!==data.name.trim().toLowerCase()))return {rows:undefined,user:undefined,conflict:true};
  const sources=[data,...(nested?[nested]:[])];
  const present=sources.flatMap(source=>historyFields.filter(key=>Object.hasOwn(source,key)).map(key=>source[key]));
  const rosters=sources.flatMap(source=>rosterFields.filter(key=>Object.hasOwn(source,key)).map(key=>source[key]));
  // Multiple possible history fields are ambiguous; do not select one by guess.
  if(present.length>1)return {rows:undefined,user:undefined,conflict:true};
  return {rows:present[0],user:rosters.length===1?rosters[0]:undefined,conflict:false};
}
/** Privacy-safe structural diagnosis: field names from a fixed allowlist only,
 * types/counts, never payload values, usernames, tokens or message contents. */
export function describeRoomHistoryShape(value:unknown):string {
  const fields=['name','user','userList','chatData','chatMess','id','own','createTime','chatMessages','chatMessage','chat_mess','messages','data','room','members','users','chat','chatMes','history','messageList','mes','page'];
  const kind=(v:unknown)=>v===null?'null':Array.isArray(v)?'array':typeof v;
  const describe=(v:unknown)=>{const obj=record(v);return obj?fields.filter(key=>Object.hasOwn(obj,key)).map(key=>`${key}:${kind(obj[key])}`).concat(`other:${Object.keys(obj).filter(key=>!fields.includes(key)).length}`).join(','):kind(v);};
  const obj=record(value);return `shape(${describe(value)})${obj&&record(obj.data)?` data(${describe(obj.data)})`:''}${obj&&record(obj.room)?` room(${describe(obj.room)})`:''}`;
}
export function roomHistoryRowsShape(value:unknown):RoomHistoryDiagnostic {
  return value===undefined?'room-history-rows-missing':value===null?'room-history-rows-null':typeof value==='string'?'room-history-rows-string':typeof value==='object'?'room-history-rows-object':'room-history-rows-other';
}
export function parseRoomHistoryResponse(input:unknown, name:string):
  | {status:'success';room:RoomHistoryDetails;messages:ChatMessage[];membersError?:string}
  | RoomHistoryFailure | null {
  // Live API uses GET_ROOM_CHAT_MES with chatData/userList; retain the Excel alias.
  const frame=parseFrame(input,ROOM_HISTORY_EVENT) ?? parseFrame(input,CHAT_HISTORY_EVENT);
  if(!frame)return null;
  if(frame.status==='error')return {status:'error',message:typeof frame.mes==='string'?frame.mes:'Không tải được lịch sử nhóm.',diagnostic:'room-history-rejected'};
  if(frame.status!==undefined&&frame.status!=='success')return {status:'error',message:'Máy chủ chưa xác nhận lịch sử nhóm.',diagnostic:'room-history-rejected'};
  const data=roomHistoryPayload(frame.data);
  if(!data)return {status:'error',message:'Lịch sử nhóm: data không hợp lệ hoặc mâu thuẫn.',diagnostic:'room-history-data'};
  if(typeof data.name!=='string'||!data.name.trim()||data.name.trim().toLowerCase()!==name.trim().toLowerCase())return {status:'error',message:'Dữ liệu lịch sử không khớp tên nhóm.',diagnostic:'room-history-name'};
  const fields=readRoomHistoryFields(data);
  if(fields.conflict)return {status:'error',message:'Lịch sử nhóm: dữ liệu lồng hoặc nhiều trường lịch sử mâu thuẫn.',diagnostic:'room-history-data'};
  const rows=normalizeRoomHistoryRows(fields.rows);
  const user=parseMembers(fields.user);
  if(!rows) {
    const rowsShape=roomHistoryRowsShape(fields.rows);
    const description=rowsShape==='room-history-rows-missing'?'thiếu trường':rowsShape==='room-history-rows-null'?'null':rowsShape==='room-history-rows-string'?'chuỗi không hợp lệ':rowsShape==='room-history-rows-object'?'object không đúng cấu trúc':'kiểu dữ liệu không hợp lệ';
    return {status:'error',message:`Lịch sử nhóm: chatMess phải là mảng tin nhắn hợp lệ (máy chủ trả ${description}).`,diagnostic:'room-history-rows',rowsShape,
      ...(frame.status==='success' && user!==null?{members:user}:{})};
  }
  // Ownership metadata can be present even when the roster is incomplete.
  // Keep it separate from the stricter roster-verified owner.
  const reportedOwner=frame.status==='success' && typeof data.own==='string' && data.own.trim() ? data.own.trim() : undefined;
  const owner=reportedOwner && user?.some(member=>member.name===reportedOwner) ? reportedOwner : undefined;
  const room:RoomHistoryDetails={name:data.name.trim(),chatMess:rows,...(user!==null?{user}:{}),...(owner?{owner}:{}),...(reportedOwner?{reportedOwner}:{})};
  const messages:ChatMessage[]=[];
  for(const item of room.chatMess){
    const outer=record(item);const row=outer && !('name' in outer)?record(outer.data):outer;
    if(!row || typeof row.to!=='string' || row.to.trim().toLowerCase()!==name.trim().toLowerCase() || ![1,'1','room'].includes(row.type as number|string))return {status:'error',message:'Lịch sử chứa bản ghi không thuộc nhóm.',diagnostic:'room-history-row-scope'};
    if(typeof row.mes==='string' && !row.mes.trim())continue;
    const message=mapRoomMessage(row,name);
    if(!message||!(typeof row.id==='string'&&row.id.trim()&&!/^(local|live|ack|unverified):/.test(row.id)||typeof row.id==='number'&&Number.isSafeInteger(row.id))||typeof row.createAt!=='string'||!row.createAt.trim())return {status:'error',message:'Lịch sử chứa bản ghi không hợp lệ.',diagnostic:'room-history-row-invalid'};
    messages.push(message);
  }
  return {status:'success',room,messages,...(user===null?{membersError:'Máy chủ không cung cấp danh sách thành viên hợp lệ (data.userList / data.user).'}:{})};
}
export function parseRoomSendResponse(input:unknown, name:string, content:string):
  | {status:'success';message:ChatMessage} | {status:'error';message:string} | null {
  const frame=parseFrame(input,'SEND_CHAT');if(!frame)return null;
  if(frame.status==='error')return {status:'error',message:typeof frame.mes==='string'?frame.mes:'Máy chủ từ chối tin nhắn nhóm.'};
  if(frame.status!=='success')return null;
  const parsed = parseSendAcknowledgement(frame.data);
  const msg=parsed ? mapRoomMessage(parsed,name) : null;
  if(!msg||msg.content!==content.trim())return null;
  return {status:'success',message:msg};
}
// The CREATE_ROOM contract is independently validated by API #6 tests.
export { parseCreateRoomResponse };
