import { sameChatUser } from './serverMessage.ts';
/** Optional extension. Must be enabled only after the official backend implements this contract. */
export function groupDisbandEvent(value:unknown):string|undefined {
  return typeof value==='string'&&/^[A-Z][A-Z0-9_]{2,63}$/.test(value)&&!['OUT_ROOM','JOIN_ROOM','CREATE_ROOM','SEND_CHAT','GET_ROOM_CHAT_MES','GET_USER_LIST','LOGOUT','LOGIN'].includes(value)?value:undefined;
}
export function parseDisbandAck(frame:unknown,event:string,room:string,requestId:string):true|null {
  if(!frame||typeof frame!=='object')return null;
  const row=frame as {event?:unknown;status?:unknown;mes?:unknown;data?:{name?:unknown;requestId?:unknown;deleted?:unknown}};
  if(row.event!==event||row.data?.requestId!==requestId||typeof row.data.name!=='string'||!sameChatUser(row.data.name,room))return null;
  if(row.status==='error')throw new Error(typeof row.mes==='string'?row.mes:'Máy chủ từ chối giải tán nhóm.');
  return row.status==='success'&&row.data.deleted===true?true:null;
}

/** Server-only invalidation, never interpreted from SEND_CHAT content. */
export function parseDisbandNotice(frame:unknown):string|null {
 if(!frame||typeof frame!=='object')return null;
 const row=frame as {event?:unknown;status?:unknown;data?:{name?:unknown;deleted?:unknown}};
 const name=row.data?.name;
 return row.event==='GROUP_DISBANDED'&&row.status==='success'&&row.data?.deleted===true&&typeof name==='string'&&name.trim()===name&&name.length>0&&name.length<=80&&!/[\x00-\x1f\x7f]/.test(name)?name:null;
}
