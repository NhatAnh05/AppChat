import {ownMediaUrl} from '../services/mediaAccess.ts';
import {useEffect,useRef,useState} from 'react';
import {type LyraMedia} from '../services/mediaMessage.ts';
import {makeStoredZip,MAX_ARCHIVE_BYTES,readBounded} from '../services/mediaArchive.ts';
import {currentSessionSignal,assertCurrentSession} from '../services/sessionScope.ts';
export default function AlbumDownload({items}:{items:LyraMedia[]}){
 const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');const active=useRef<AbortController|null>(null);useEffect(()=>()=>active.current?.abort(),[]);
 const download=async()=>{if(active.current)return;const controller=new AbortController();active.current=controller;const session=currentSessionSignal(),signal=AbortSignal.any([session,controller.signal]);setBusy(true);setNotice('');try{const entries=[];let total=0;for(const item of items){const url=ownMediaUrl(item.url);if(!url)throw new Error('Chỉ hỗ trợ ZIP cho tệp Cloudinary đã cấu hình hoặc Media Server cùng origin.');const response=await fetch(url,{credentials:'same-origin',signal,redirect:'error'});const data=await readBounded(response,Math.min(25*1048576,MAX_ARCHIVE_BYTES-total));total+=data.length;entries.push({name:item.name,data});setNotice(`Đã tải ${entries.length}/${items.length} tệp`);}assertCurrentSession(session);signal.throwIfAborted();const blob=makeStoredZip(entries);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='LyraChat-album.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setNotice('Đã tạo ZIP.');}catch(e){setNotice(e instanceof Error?e.message:'Không tạo được ZIP.');}finally{active.current=null;setBusy(false);}};
 if(items.length<2||items.some(item=>!ownMediaUrl(item.url)))return null;
 return <div className="lyra-media-extra"><button type="button" disabled={busy} onClick={()=>void download()}><i className="bi bi-file-zip"/> Tải album ZIP (≤ 100 MiB)</button>{busy&&<button type="button" onClick={()=>active.current?.abort()}>Hủy</button>}{notice&&<small role="status">{notice}</small>}</div>;
}
