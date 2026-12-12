import { clientId } from "../utils/clientId.ts";
import {useEffect,useRef,useState} from 'react';
import {prepareImage} from '../services/mediaTransfer.ts';
import type {LyraMedia,LyraMediaKind} from '../services/mediaMessage.ts';
import {encodeMediaCollection} from '../services/mediaMessage.ts';
import {assertCurrentSession} from '../services/sessionScope.ts';
export type DraftFile={file:File;kind:LyraMediaKind};
type Row=DraftFile & {id:string;percent:number;result?:LyraMedia;error?:string};
function Preview({file}:{file:File}){
 const ref=useRef<HTMLImageElement|HTMLVideoElement|null>(null);
 useEffect(()=>{const el=ref.current;if(!el)return;const url=URL.createObjectURL(file);el.src=url;return()=>{el.removeAttribute('src');URL.revokeObjectURL(url);};},[file]);
 if(file.type.startsWith('image/'))return <img ref={el=>{ref.current=el;}} alt={file.name}/>;
 if(file.type.startsWith('audio/'))return <span>Ghi âm</span>;
 if(file.type.startsWith('video/'))return <video ref={el=>{ref.current=el;}} controls preload="metadata"/>;
 return <i className="bi bi-file-earmark" aria-hidden="true"/>;
}
export default function MediaDraft({files,session,upload,onSend,onClose}:{files:DraftFile[];session:AbortSignal;upload:(file:File,kind:LyraMediaKind,signal:AbortSignal,progress:(n:number)=>void)=>Promise<LyraMedia>;onSend:(value:string)=>Promise<void>;onClose:()=>void}){
 const [rows,setRows]=useState<Row[]>(()=>files.map(f=>({...f,id:clientId(),percent:0})));
 const [quality,setQuality]=useState<'standard'|'hd'>('hd');const [caption,setCaption]=useState('');const [phase,setPhase]=useState<'idle'|'upload'|'send'>('idle');const [error,setError]=useState('');
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 const update=(id:string,patch:Partial<Row>)=>setRows(old=>old.map(row=>row.id===id?{...row,...patch}:row));
 const run=async(only?:string)=>{
  if(active.current)return;
  const controller=new AbortController();active.current=controller;const signal=AbortSignal.any([session,controller.signal]);setPhase('upload');setError('');
  const results=new Map(rows.flatMap(row=>row.result?[[row.id,row.result] as const]:[]));
  try{
   for(const row of rows){if(signal.aborted)break;if(results.has(row.id)||(only&&only!==row.id))continue;
    update(row.id,{error:undefined,percent:0});
    try{const prepared=await prepareImage(row.file,quality);signal.throwIfAborted();const result=await upload(prepared,row.kind,signal,percent=>update(row.id,{percent}));signal.throwIfAborted();results.set(row.id,result);update(row.id,{result,percent:100});}
    catch(e){update(row.id,{error:signal.aborted?'Đã hủy':e instanceof Error?e.message:'Tải lên thất bại',percent:0});}
   }
   if(signal.aborted){setError('Đã dừng tải lên. Tệp đã hoàn tất vẫn được giữ trong danh sách; chưa gửi tin nhắn.');return;}
   assertCurrentSession(session);
   if(!only&&results.size===rows.length){const encoded=encodeMediaCollection(rows.map(row=>results.get(row.id)!),caption);setPhase('send');await onSend(encoded);onClose();}
   else if(!only)setError('Một số tệp chưa tải thành công. Thử lại hoặc bỏ tệp lỗi trước khi gửi.');
  }catch(e){setError(e instanceof Error?e.message:'Không gửi được album.');}
  finally{active.current=null;setPhase('idle');}
 };
 return <section className="lyra-media-draft" aria-label="Chuẩn bị gửi tệp"><header><strong>Chuẩn bị gửi · {rows.length}/20 tệp</strong><button type="button" disabled={phase!=='idle'} onClick={onClose}>Đóng</button></header>
 <div className="lyra-draft-files">{rows.map(row=><div key={row.id} className="lyra-draft-row"><Preview file={row.file}/><div><strong>{row.file.name}</strong><small>{(row.file.size/1048576).toFixed(2)} MiB · {row.result?'Đã tải lên cloud':row.error||`${row.percent}%`}</small><progress max={100} value={row.percent} aria-label={`Tiến độ ${row.file.name}`}/></div>{row.error&&!row.result&&<button type="button" disabled={phase!=='idle'} onClick={()=>void run(row.id)}>Thử lại</button>}<button type="button" disabled={phase!=='idle'} onClick={()=>setRows(old=>old.filter(r=>r.id!==row.id))} aria-label={`Bỏ ${row.file.name}`}>×</button></div>)}</div>
 <small>Tệp mới được lưu trên Cloudinary (tối đa 25 MiB/tệp, tùy giới hạn gói). Người nhận có thể xem lại khi người gửi offline. Chỉ gửi tệp không nhạy cảm: ai có URL đều có thể truy cập.</small><label>Chất lượng ảnh <select value={quality} disabled={phase!=='idle'||rows.some(r=>r.result)} onChange={e=>setQuality(e.target.value==='hd'?'hd':'standard')}><option value="hd">HD – tệp gốc</option><option value="standard">Tiêu chuẩn – nén JPEG</option></select></label>
 <textarea maxLength={1000} rows={2} disabled={phase!=='idle'} value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Chú thích album (tối đa 1000 ký tự)"/>
 {error&&<p role="alert">{error}</p>}
 <footer>{phase==='upload'&&<button type="button" onClick={()=>active.current?.abort()}>Hủy chuẩn bị</button>}<button type="button" disabled={phase!=='idle'||!rows.length} onClick={()=>void run()}>{phase==='send'?'Đang gửi…':phase==='upload'?'Đang chuẩn bị…':`Gửi ${rows.length} tệp`}</button></footer></section>;
}
