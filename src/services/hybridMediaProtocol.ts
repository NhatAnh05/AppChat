/** Bounded text attachments and P2P descriptors. No arbitrary data/blob URLs from the wire. */
export const INLINE_BYTES = 4096;
export const P2P_MAX_BYTES = 25 * 1024 * 1024;
export const MEDIA_MIMES = ['image/png','image/jpeg','image/gif','image/webp','image/avif','audio/wav','audio/webm','audio/mp4','video/mp4','video/webm','video/quicktime','application/pdf','text/plain','text/csv','application/zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation'] as const;
export const allowedMime = (mime:string) => (MEDIA_MIMES as readonly string[]).includes(mime);
export function inlineUrl(mime:string, bytes:Uint8Array):string {
 if(!allowedMime(mime)||!bytes.length||bytes.length>INLINE_BYTES)throw new Error('Tệp Base64 vượt giới hạn hoặc định dạng không hỗ trợ.');
 return `data:${mime};base64,${btoa(String.fromCharCode(...bytes))}`;
}
export function isInlineUrl(value:string):boolean {
 if(value.length>6000)return false;
 const m=/^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!m||!allowedMime(m[1])||m[2].length%4!==0)return false;
 try{const raw=atob(m[2]);return raw.length>0&&raw.length<=INLINE_BYTES&&btoa(raw)===m[2];}catch{return false;}
}
export type PeerMediaRef={id:string;owner:string;peer:string;scope?:'room';mime:string;size:number;sha256:string};
export function validPeerRef(v:unknown):v is PeerMediaRef {
 if(!v||typeof v!=='object')return false;
 const r=v as PeerMediaRef;
 return typeof r.id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(r.id)&&typeof r.owner==='string'&&r.owner.trim()!==''&&r.owner.length<=100&&typeof r.peer==='string'&&r.peer.trim()!==''&&r.peer.length<=100&&(r.scope===undefined||(r.scope==='room'&&r.peer.length<=80&&!/[\x00-\x1f\x7f]/.test(r.peer)))&&typeof r.mime==='string'&&allowedMime(r.mime)&&Number.isInteger(r.size)&&r.size>0&&r.size<=P2P_MAX_BYTES&&typeof r.sha256==='string'&&/^[a-f0-9]{64}$/.test(r.sha256);
}
export function peerUrl(r:PeerMediaRef):string {
 if(!validPeerRef(r))throw new Error('Thông tin tệp P2P không hợp lệ.');
 return 'lyra-p2p:'+encodeURIComponent(JSON.stringify(r));
}
export function parsePeerUrl(value:string):PeerMediaRef|null {
 if(!value.startsWith('lyra-p2p:')||value.length>2400)return null;
 try{const r:unknown=JSON.parse(decodeURIComponent(value.slice(9)));return validPeerRef(r)?r:null;}catch{return null;}
}
export const normalizeUser=(s:string)=>s.trim().toLowerCase();
export const sameRef=(a:PeerMediaRef,b:PeerMediaRef)=>a.id===b.id&&a.scope===b.scope&&normalizeUser(a.owner)===normalizeUser(b.owner)&&normalizeUser(a.peer)===normalizeUser(b.peer)&&a.mime===b.mime&&a.size===b.size&&a.sha256===b.sha256;
export async function sha256(bytes:ArrayBuffer):Promise<string>{return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}

/** Room descriptors identify a room, never a single recipient. Original audience
 * is kept in the sender's local cache, not broadcast in the chat payload. */
export function roomMediaAudience(owner:string,members:readonly string[]):string[]{
 const normalized=members.map(normalizeUser);
 if(!normalized.includes(normalizeUser(owner)))throw new Error('Bạn không có trong danh sách thành viên nhóm do máy chủ cung cấp.');
 return [...new Set(normalized.filter(name=>name&&name!==normalizeUser(owner)))].sort();
}
export function canServePeerMedia(ref:PeerMediaRef,owner:string,requester:string,audience:readonly string[]=[]):boolean{
 if(normalizeUser(ref.owner)!==normalizeUser(owner)||normalizeUser(owner)===normalizeUser(requester))return false;
 return ref.scope==='room'?audience.includes(normalizeUser(requester)):normalizeUser(ref.peer)===normalizeUser(requester);
}
export function hasCurrentRoomMediaMembers(ref:PeerMediaRef,requester:string,members:readonly string[]):boolean{
 const names=members.map(normalizeUser);
 return ref.scope==='room'&&names.includes(normalizeUser(ref.owner))&&names.includes(normalizeUser(requester));
}
