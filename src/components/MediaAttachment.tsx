import AudioWave from './AudioWave';
import DocumentPreview from './DocumentPreview';
import {ownMediaUrl} from '../services/mediaAccess.ts';
import { useState } from 'react';
import type { LyraMedia } from '../services/mediaMessage';
import {useResolvedMedia} from '../services/useResolvedMedia.ts';
import {isInlineUrl} from '../services/hybridMediaProtocol.ts';
import { currentSessionSignal, assertCurrentSession, isCurrentSession } from '../services/sessionScope.ts';

function formatSize(size:number|undefined):string {
  if(size===undefined)return '';
  if(size<1024)return `${size} B`;
  if(size<1024*1024)return `${(size/1024).toFixed(1)} KB`;
  return `${(size/(1024*1024)).toFixed(1)} MB`;
}
/** One media item has its own loading/error state. Remount on URL change. */
export default function MediaAttachment({media,thumbnail=false,onOpen}:{media:LyraMedia;thumbnail?:boolean;onOpen?:()=>void}) {
  const [previewOpen,setPreviewOpen]=useState(false);
  const [failed,setFailed]=useState(false);
  const [visualWidth,setVisualWidth]=useState(320);
  const fitVisual=(width:number,height:number)=>{if(width>0&&height>0)setVisualWidth(Math.min(320,width,300*width/height));};
  const [attempt,setAttempt]=useState(0);
  const [downloadBusy,setDownloadBusy]=useState(false);
  const [downloadError,setDownloadError]=useState('');
  const resolved=useResolvedMedia(media.url);
  const url=resolved.url;
  const ownMedia=Boolean(url)&&(Boolean(resolved.peer)||isInlineUrl(url)||Boolean(ownMediaUrl(media.url)));
  if(resolved.peer&&!url)return <div className="lyra-media-fallback"><i className="bi bi-file-earmark-arrow-down"/><strong>{media.name}</strong><small>{formatSize(media.size)} · WebRTC P2P{resolved.peer.scope==='room'?' · Nhóm':''}</small><button type="button" disabled={resolved.busy} onClick={resolved.receive}>{resolved.busy?'Đang chờ kết nối / nhận…':resolved.error?'Thử nhận lại':'Nhận tệp trực tiếp'}</button><small role="status">{resolved.error||'Đã nhận thông tin tệp, chưa tải nội dung. Người gửi cần online trên thiết bị có tệp gốc; có thể thử lại sau.'}</small></div>;
  const download=async()=>{
    if(downloadBusy)return;
    const session=currentSessionSignal();
    setDownloadBusy(true);setDownloadError('');
    try{
      const response=await fetch(url,{credentials:'same-origin',referrerPolicy:'no-referrer',redirect:'error',signal:session});
      if(!response.ok || /^(application\/json|text\/html)/i.test(response.headers.get('content-type')||''))throw new Error(`Không tải được tệp (HTTP ${response.status}). Tệp cũ có thể chưa có quyền hoặc không còn tồn tại.`);
      const blob=await response.blob();assertCurrentSession(session);
      const blobUrl=URL.createObjectURL(blob);
      const anchor=document.createElement('a');anchor.href=blobUrl;anchor.download=media.name;anchor.click();
      setTimeout(()=>URL.revokeObjectURL(blobUrl),30_000);
    }catch(error){if(isCurrentSession(session))setDownloadError(error instanceof Error?error.message:'Không tải được tệp.');}
    finally{if(isCurrentSession(session))setDownloadBusy(false);}
  };
  const retry=()=>{setFailed(false);setAttempt(v=>v+1);};
  if(failed)return <div className="lyra-media-fallback" role="status">
    <i className="bi bi-exclamation-circle" aria-hidden="true" />
    <span>Không tải được {media.kind==='video'?'video':media.kind==='audio'?'ghi âm':'ảnh'}. Tệp có thể đã mất hoặc bạn chưa có quyền truy cập.</span>
    <button type="button" onClick={retry}>Thử lại</button>
    {!resolved.peer&&!isInlineUrl(url)&&<a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tệp</a>}
  </div>;
  return <div className="chat-media" style={!thumbnail&&['image','gif','video'].includes(media.kind)?{width:visualWidth,maxWidth:'100%'}:undefined}>
    {(media.kind==='image'||media.kind==='gif')&&<button type="button" className="lyra-visual-media lyra-viewer-trigger" onClick={onOpen} aria-label={`Xem ${media.name}`}><img key={attempt} src={url} alt={media.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onLoad={e=>fitVisual(e.currentTarget.naturalWidth,e.currentTarget.naturalHeight)} onError={()=>setFailed(true)} /></button>}
    {media.kind==='video'&&<video className="lyra-visual-media" key={attempt} src={url} controls playsInline preload="metadata" onLoadedMetadata={e=>fitVisual(e.currentTarget.videoWidth,e.currentTarget.videoHeight)} onError={()=>setFailed(true)} />}
    {(media.kind==='image'||media.kind==='gif')&&ownMedia&&<><button type="button" className="lyra-file-download" disabled={downloadBusy} onClick={()=>void download()}>Tải ảnh gốc</button>{downloadError&&<p role="alert">{downloadError}</p>}</>}
    {media.kind==='video'&&ownMedia&&<><button type="button" className="lyra-file-download" disabled={downloadBusy} onClick={()=>void download()}>{downloadBusy?'Đang tải…':'Tải video gốc'}</button>{downloadError&&<p role="alert">{downloadError}</p>}</>}
    {media.kind==='audio'&&<><AudioWave key={attempt} url={url} name={media.name} onError={()=>setFailed(true)}/>{ownMedia&&<button type="button" className="lyra-file-download" disabled={downloadBusy} onClick={()=>void download()}>{downloadBusy?'Đang tải…':'Tải ghi âm'}</button>}{downloadError&&<p role="alert" className="lyra-file-error">{downloadError}</p>}</>}
    {media.kind==='file'&&ownMedia&&/\.(pdf|txt|csv)$/i.test(media.name)&&<button type="button" className="lyra-file-download" onClick={()=>setPreviewOpen(true)}><i className="bi bi-eye"/> Xem trước</button>}
    {previewOpen&&<DocumentPreview url={url} name={media.name} onClose={()=>setPreviewOpen(false)}/>}
    {media.kind==='file'&&ownMedia&&<><button type="button" className="lyra-file-card lyra-file-download" disabled={downloadBusy} onClick={()=>void download()}>
      <i className="bi bi-file-earmark-arrow-down" aria-hidden="true" />
      <span><strong>{media.name}</strong><small>{downloadBusy?'Đang tải…':formatSize(media.size)||'Tải tệp đính kèm'}</small></span>
    </button>{downloadError&&<p role="alert" className="lyra-file-error">{downloadError}</p>}</>}
    {media.kind==='file'&&!ownMedia&&<a className="media-file-link lyra-file-card" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" download={media.name}>
      <i className="bi bi-file-earmark-arrow-down" aria-hidden="true" />
      <span><strong>{media.name}</strong><small>{formatSize(media.size)||'Tải tệp đính kèm'}</small></span>
    </a>}
  </div>;
}
