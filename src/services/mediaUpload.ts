import {cloudinaryConfig, uploadCloudFile, type CloudinaryConfig} from './cloudinaryMedia.ts';
import {sameChatUser} from './serverMessage.ts';
import { canonicalRoomName, roomAccessDenied } from './roomAccessState.ts';
import { assertCurrentSession, currentSessionSignal } from './sessionScope.ts';
import type { LyraMedia, LyraMediaKind } from './mediaMessage.ts';
import {INLINE_BYTES, inlineUrl, peerUrl, sha256, type PeerMediaRef} from './hybridMediaProtocol.ts';
import {storePeerMedia} from './hybridMediaCache.ts';
const fileTypes: Record<string,string> = {
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif',
  wav:'audio/wav',weba:'audio/webm',m4a:'audio/mp4',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',pdf:'application/pdf',txt:'text/plain',csv:'text/csv',zip:'application/zip',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export function mediaMime(file: Pick<File,'name'|'type'>): string {
  if (file.type==='application/x-zip-compressed') return 'application/zip';
  if (file.type==='application/x-zip') return 'application/zip';
  const base = file.type.split(';')[0].trim().toLowerCase();
  return base && base !== 'application/octet-stream' ? base : fileTypes[file.name.split('.').at(-1)?.toLowerCase() || ''] || 'application/octet-stream';
}
export const MAX_FILE_SIZE = 25 * 1024 * 1024;

export function validateMediaFile(file: Pick<File,'name'|'type'|'size'>, kind: LyraMediaKind): void {
  const mime = mediaMime(file);
  if (!Object.values(fileTypes).includes(mime)) throw new Error(`Định dạng không hỗ trợ: ${file.name}`);
  if (!file.size) throw new Error("Tệp rỗng không thể gửi.");
  if (file.size > MAX_FILE_SIZE) throw new Error("Tệp vượt quá 25 MB.");
  if (kind === "image" && !mime.startsWith("image/")) throw new Error("Hãy chọn tệp ảnh.");
  if (kind === "video" && !mime.startsWith("video/")) throw new Error("Hãy chọn tệp video.");
  if (kind === "gif" && mime !== "image/gif") throw new Error("Hãy chọn tệp GIF.");

  if (kind === "audio" && !["audio/webm","audio/mp4","audio/wav"].includes(mime)) throw new Error("Định dạng ghi âm không được hỗ trợ.");

}

/** Legacy sender retained only for regression tests and compatibility tooling. New UI uses cloud upload. */
export async function prepareLegacyMedia(file:File,kind:LyraMediaKind,user:string,target:string,isGroup:boolean,session=currentSessionSignal(),options?:{signal:AbortSignal;onProgress:(percent:number)=>void;inlineLimit?:number;roomMembers?:()=>Promise<readonly string[]>}):Promise<LyraMedia>{
 assertCurrentSession(session);validateMediaFile(file,kind);const mime=mediaMime(file);
 if(isGroup&&roomAccessDenied(target))throw new Error('Máy chủ đã từ chối quyền thành viên. Hãy tham gia nhóm lại.');
 const signal=options?AbortSignal.any([session,options.signal]):session;signal.throwIfAborted();
 const displayKind:LyraMediaKind=mime==='image/gif'?'gif':kind==='file'&&mime.startsWith('image/')?'image':kind==='file'&&mime.startsWith('video/')?'video':kind==='file'&&mime.startsWith('audio/')?'audio':kind;
 const bytes=await file.arrayBuffer();assertCurrentSession(session);signal.throwIfAborted();
 let url:string;
 if(bytes.byteLength<=Math.min(INLINE_BYTES,options?.inlineLimit??INLINE_BYTES)){url=inlineUrl(mime,new Uint8Array(bytes));}
 else{
  if(!crypto.subtle||typeof RTCPeerConnection==='undefined')throw new Error('Cần HTTPS hoặc localhost và trình duyệt hỗ trợ WebRTC.');
  const members=isGroup?await (options?.roomMembers?.()??import('./groupMediaRoster.ts').then(m=>m.verifiedMediaRoomMembers(target,user,session))):undefined;
  signal.throwIfAborted();assertCurrentSession(session);
  const ref:PeerMediaRef={...(isGroup?{scope:'room' as const}:{}),id:crypto.randomUUID(),owner:user,peer:isGroup?canonicalRoomName(target):target,mime,size:bytes.byteLength,sha256:await sha256(bytes)};
  signal.throwIfAborted();if(isGroup&&roomAccessDenied(target))throw new Error('Máy chủ đã từ chối quyền thành viên. Hãy tham gia nhóm lại.');await storePeerMedia(user,ref,new Blob([bytes],{type:mime}),session,members);url=peerUrl(ref);
 }
 assertCurrentSession(session);signal.throwIfAborted();options?.onProgress(100);return {kind:displayKind,url,name:file.name,size:file.size};
}

/** New attachments use persistent Cloudinary storage, never a silent P2P fallback. */
export async function uploadMedia(file:File,kind:LyraMediaKind,user:string,target:string,isGroup:boolean,session=currentSessionSignal(),options?:{signal:AbortSignal;onProgress:(percent:number)=>void;roomMembers?:()=>Promise<readonly string[]>;config?:CloudinaryConfig}):Promise<LyraMedia>{
 assertCurrentSession(session);validateMediaFile(file,kind);
 const config=options?.config??cloudinaryConfig();
 if(!config)throw new Error('Chưa cấu hình Cloudinary. Điền cloud name, unsigned upload preset và bật VITE_CLOUDINARY_PUBLIC_MEDIA=1 trong .env.local, rồi khởi động lại Vite.');
 const signal=options?AbortSignal.any([session,options.signal]):session;signal.throwIfAborted();
 if(isGroup){
  if(roomAccessDenied(target))throw new Error('Máy chủ đã từ chối quyền thành viên.');
  const members=await (options?.roomMembers?.()??import('./groupMediaRoster.ts').then(m=>m.verifiedMediaRoomMembers(target,user,session)));
  if(!members.some(name=>sameChatUser(name,user)))throw new Error('Chưa xác minh được quyền thành viên nhóm.');
 }
 assertCurrentSession(session);signal.throwIfAborted();
 if(isGroup&&roomAccessDenied(target))throw new Error('Máy chủ đã từ chối quyền thành viên.');
 const mime=mediaMime(file);
 const displayKind:LyraMediaKind=mime==='image/gif'?'gif':kind==='file'&&mime.startsWith('image/')?'image':kind==='file'&&mime.startsWith('video/')?'video':kind==='file'&&mime.startsWith('audio/')?'audio':kind;
 const url=await uploadCloudFile(file,mime,config,signal,options?.onProgress);
 assertCurrentSession(session);signal.throwIfAborted();
 if(isGroup&&roomAccessDenied(target))throw new Error('Quyền thành viên đã thay đổi trong khi tải tệp. Chưa gửi tin nhắn.');
 options?.onProgress(100);
 return {kind:displayKind,url,name:file.name,size:file.size};
}
