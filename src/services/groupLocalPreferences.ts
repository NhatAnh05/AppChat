import { normalizeRoomName } from './createRoomProtocol.ts';
export type GroupAliases = Record<string,string>;
const key = (name:string) => name.trim().toLocaleLowerCase('vi');
const storageKey = (user:string) => `lyra-group-aliases-v1:${key(user)}`;
export function readGroupAliases(user:string):GroupAliases {
  const result:GroupAliases=Object.create(null);
  try {
    const data:unknown=JSON.parse(localStorage.getItem(storageKey(user))??'{}');
    if(data && typeof data==='object' && !Array.isArray(data))for(const [room,alias] of Object.entries(data)){
      if(typeof alias==='string')try{result[key(room)]=normalizeRoomName(alias);}catch{/* ignore invalid stored values */}
    }
  }catch{/* storage unavailable */}
  return result;
}
export function groupDisplayName(aliases:GroupAliases,room:string):string {
  const k=key(room);return Object.hasOwn(aliases,k)?aliases[k]:room;
}
export function updateGroupAlias(user:string,aliases:GroupAliases,room:string,value:string):GroupAliases {
  const alias=normalizeRoomName(value);
  const next:GroupAliases=Object.assign(Object.create(null),aliases);
  if(alias===room.trim())delete next[key(room)];else next[key(room)]=alias;
  localStorage.setItem(storageKey(user),JSON.stringify(next));
  return next;
}
