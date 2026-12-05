/** XHR supplies real upload byte progress. Cancellation is not server deletion. */
export function uploadRequest(url:string, file:File, mime:string, signal:AbortSignal, progress:(percent:number)=>void):Promise<Response> {
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(new DOMException('Đã hủy tải lên','AbortError'));return;}
    const xhr=new XMLHttpRequest();
    const abort=()=>xhr.abort();
    const cleanup=()=>signal.removeEventListener('abort',abort);
    xhr.open('POST',url);xhr.timeout=180_000;
    xhr.setRequestHeader('Content-Type',mime);xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));
    xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.min(99,Math.floor(e.loaded/e.total*100)));};
    xhr.onload=()=>{cleanup();if(xhr.status<200||xhr.status>599){reject(new Error('Phản hồi tải lên không hợp lệ.'));return;}resolve(new Response(xhr.responseText,{status:xhr.status}));};
    xhr.onerror=xhr.ontimeout=()=>{cleanup();reject(new Error('Không kết nối được máy chủ lưu tệp.'));};
    xhr.onabort=()=>{cleanup();reject(new DOMException('Đã hủy tải lên','AbortError'));};
    signal.addEventListener('abort',abort,{once:true});
    try{xhr.send(file);}catch(e){cleanup();reject(e);}
  });
}
export async function prepareImage(file:File,quality:'standard'|'hd'):Promise<File>{
  if(quality==='hd'||file.type!=='image/jpeg')return file;
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');if(!ctx)return file;ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const mime='image/jpeg';
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime,.82));
    if(!blob||blob.size>=file.size||blob.type!==mime)return file;
    return new File([blob],file.name.replace(/\.[^.]+$/,'.jpg'),{type:mime});
  }finally{bitmap.close();}
}
