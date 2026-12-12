import { normalizeUser, sameRef, canServePeerMedia, roomMediaAudience, type PeerMediaRef } from './hybridMediaProtocol.ts';
import { assertCurrentSession } from './sessionScope.ts';
type Entry={key:string;ref:PeerMediaRef;blob:Blob;at:number;audience?:string[]};
const LIMIT=150*1024*1024;
function openDb():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open('lyra-hybrid-media-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('files',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
const key=(user:string,ref:PeerMediaRef)=>JSON.stringify([normalizeUser(user),ref.id]);
const allowed=(user:string,ref:PeerMediaRef)=>ref.scope==='room'||[normalizeUser(ref.owner),normalizeUser(ref.peer)].includes(normalizeUser(user));
async function readEntry(user:string,ref:PeerMediaRef,session:AbortSignal):Promise<Entry|null>{
 assertCurrentSession(session);if(!allowed(user,ref))return null;
 const db=await openDb();try{const result=await new Promise<Entry|undefined>((resolve,reject)=>{const r=db.transaction('files').objectStore('files').get(key(user,ref));r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});assertCurrentSession(session);return result&&sameRef(result.ref,ref)&&result.blob.size===ref.size&&result.blob.type===ref.mime?result:null;}finally{db.close();}
}
export async function readPeerMedia(user:string,ref:PeerMediaRef,session:AbortSignal):Promise<Blob|null>{
 return (await readEntry(user,ref,session))?.blob??null;
}
/** Exact original descriptor and original audience are required before serving. */
export async function readPeerMediaForRequester(user:string,requester:string,ref:PeerMediaRef,session:AbortSignal):Promise<Blob|null>{
 const entry=await readEntry(user,ref,session);
 return entry&&canServePeerMedia(entry.ref,user,requester,entry.audience)?entry.blob:null;
}
export async function storePeerMedia(user:string,ref:PeerMediaRef,blob:Blob,session:AbortSignal,members?:readonly string[]):Promise<void>{
 assertCurrentSession(session);if(!allowed(user,ref)||blob.size!==ref.size||blob.type!==ref.mime)throw new Error('Tệp P2P không hợp lệ.');
 const owner=normalizeUser(user)===normalizeUser(ref.owner);
 const audience=ref.scope==='room'&&owner?roomMediaAudience(user,members??[]):undefined;
 const db=await openDb();try{assertCurrentSession(session);await new Promise<void>((resolve,reject)=>{const tx=db.transaction('files','readwrite');const store=tx.objectStore('files');const r=store.getAll();const id=key(user,ref);const abort=()=>{try{tx.abort();}catch{/* completed */}};session.addEventListener('abort',abort,{once:true});tx.oncomplete=()=>{session.removeEventListener('abort',abort);resolve();};tx.onabort=tx.onerror=()=>{session.removeEventListener('abort',abort);reject(new Error('Không lưu được tệp trên thiết bị (kiểm tra dung lượng trình duyệt).'));};r.onsuccess=()=>{if(session.aborted){abort();return;}const rows=(r.result as Entry[]).filter(e=>e.key!==id).sort((a,b)=>a.at-b.at);let total=rows.reduce((n,e)=>n+e.blob.size,blob.size);for(const row of rows){if(total<=LIMIT)break;store.delete(row.key);total-=row.blob.size;}store.put({key:id,ref,blob,at:Date.now(),...(audience?{audience}:{})} satisfies Entry);};});assertCurrentSession(session);}finally{db.close();}
}
