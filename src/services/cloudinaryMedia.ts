/** Direct unsigned upload for classroom use. Never include API secret in a Vite bundle. */
export type CloudinaryConfig = {cloudName:string; uploadPreset:string};
export type CloudResource = 'image'|'video'|'raw';
type Env = {VITE_CLOUDINARY_CLOUD_NAME?:unknown; VITE_CLOUDINARY_UPLOAD_PRESET?:unknown; VITE_CLOUDINARY_PUBLIC_MEDIA?:unknown};
export function cloudinaryConfig(env:Env|undefined=import.meta.env as Env|undefined):CloudinaryConfig|null {
 const cloudName=typeof env?.VITE_CLOUDINARY_CLOUD_NAME==='string'?env.VITE_CLOUDINARY_CLOUD_NAME.trim():'';
 const uploadPreset=typeof env?.VITE_CLOUDINARY_UPLOAD_PRESET==='string'?env.VITE_CLOUDINARY_UPLOAD_PRESET.trim():'';
 return env?.VITE_CLOUDINARY_PUBLIC_MEDIA==='1'&&/^[a-zA-Z0-9_-]{1,100}$/.test(cloudName)&&/^[a-zA-Z0-9_-]{1,100}$/.test(uploadPreset)?{cloudName,uploadPreset}:null;
}
export function cloudResource(mime:string):CloudResource {
 return mime.startsWith('image/')?'image':mime.startsWith('video/')||mime.startsWith('audio/')?'video':'raw';
}
/** Only accept the standard HTTPS CDN of our own Cloudinary product environment. */
export function cloudDeliveryUrl(value:unknown,cloudName:string,resource?:CloudResource):string|null {
 if(typeof value!=='string'||value.length>2048)return null;
 try {const url=new URL(value);const segments=url.pathname.split('/');
  if(url.origin!=='https://res.cloudinary.com'||url.username||url.password||url.search||url.hash||segments[1]!==cloudName||!['image','video','raw'].includes(segments[2])||(resource&&segments[2]!==resource)||segments[3]!=='upload'||!/^v\d+$/.test(segments[4])||segments.length<6||!segments.slice(5).every(s=>s&&s!=='.'&&s!=='..'&&!/%2f|%5c/i.test(s)))return null;
  return url.href;
 }catch{return null;}
}
export function parseCloudUploadResponse(body:unknown,config:CloudinaryConfig,resource:CloudResource):string {
 const row=body&&typeof body==='object'?body as {secure_url?:unknown;resource_type?:unknown;type?:unknown}:null;
 const url=cloudDeliveryUrl(row?.secure_url,config.cloudName,resource);
 if(!url||row?.resource_type!==resource||row.type!=='upload')throw new Error('Cloudinary trả đường dẫn hoặc loại tệp không hợp lệ. Chưa gửi tin nhắn.');
 return url;
}
export function uploadCloudFile(file:File,mime:string,config:CloudinaryConfig,signal:AbortSignal,onProgress?:(n:number)=>void):Promise<string> {
 signal.throwIfAborted();
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(config.cloudName)||!config.uploadPreset)throw new Error('Cấu hình Cloudinary không hợp lệ.');
 const resource=cloudResource(mime);
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();let done=false;
  const finish=(error:Error|null,url?:string)=>{if(done)return;done=true;signal.removeEventListener('abort',cancel);if(error)reject(error);else resolve(url!);};
  const cancel=()=>{finish(new Error('Đã hủy tải tệp.'));xhr.abort();};
  xhr.open('POST',`https://api.cloudinary.com/v1_1/${config.cloudName}/${resource}/upload`);
  xhr.timeout=180_000; xhr.responseType='json'; xhr.withCredentials=false;
  xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total>0&&!done)onProgress?.(Math.min(99,Math.floor(e.loaded/e.total*100)));};
  xhr.onload=()=>{if(xhr.status<200||xhr.status>=300){const detail=xhr.response?.error?.message;finish(new Error(`Cloudinary tải lên thất bại (HTTP ${xhr.status}). ${typeof detail==='string'?detail.slice(0,180):'Kiểm tra preset, định dạng và dung lượng.'}`));return;}
   try{finish(null,parseCloudUploadResponse(xhr.response,config,resource));}catch(e){finish(e instanceof Error?e:new Error('Phản hồi Cloudinary không hợp lệ.'));}};
  xhr.onerror=()=>finish(new Error('Không kết nối được Cloudinary. Kiểm tra mạng và thử lại.'));
  xhr.ontimeout=()=>finish(new Error('Hết thời gian tải tệp lên Cloudinary.'));
  xhr.onabort=()=>finish(new Error('Đã hủy tải tệp.'));
  signal.addEventListener('abort',cancel,{once:true});if(signal.aborted){cancel();return;}
  const data=new FormData();data.append('file',file,file.name);data.append('upload_preset',config.uploadPreset);
  try{xhr.send(data);}catch(e){finish(e instanceof Error?e:new Error('Không gửi được tệp.'));}
 });
}
