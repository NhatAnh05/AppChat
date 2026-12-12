import {useEffect,useState} from 'react';
import {parsePeerUrl} from './hybridMediaProtocol.ts';
import {readPeerMedia} from './hybridMediaCache.ts';
import {fetchPeerMedia} from './hybridMediaTransport.ts';
import {getAuthenticatedUsername} from './loginService.ts';
import {readLoginSession} from './sessionStore.ts';
import {currentSessionSignal,isCurrentSession} from './sessionScope.ts';
import {resolveLocalMediaUrl} from './mediaProtocol.ts';
/** Object URLs are view-local and never sent over WebSocket. */
export function useResolvedMedia(value:string){
 const [resolved,setResolved]=useState<{value:string;url:string}|null>(null);const [request,setRequest]=useState<{value:string;count:number}>({value:'',count:0});const [status,setStatus]=useState<{value:string;message:string;busy:boolean}>({value:'',message:'',busy:false});
 const peer=parsePeerUrl(value);
 useEffect(()=>{const ref=parsePeerUrl(value);if(!ref)return;const user=getAuthenticatedUsername()??readLoginSession()?.username;const session=currentSessionSignal();let cancelled=false,objectUrl='';const cancellation=new AbortController();const requested=request.value===value&&request.count>0;
 if(!user)return;setResolved(null);setStatus({value,message:'',busy:requested});
 void(async()=>{try{const cached=await readPeerMedia(user,ref,session);if(cancelled)return;const blob=cached??(requested?await fetchPeerMedia(user,ref,session,p=>{if(!cancelled)setStatus({value,message:`Đang nhận ${p}%`,busy:true});},cancellation.signal):null);if(cancelled||!isCurrentSession(session))return;if(blob){objectUrl=URL.createObjectURL(blob);setResolved({value,url:objectUrl});}setStatus({value,message:'',busy:false});}catch(error){if(!cancelled&&isCurrentSession(session))setStatus({value,message:error instanceof Error?error.message:'Không đọc được tệp P2P.',busy:false});}})();
 const cleanup=()=>{cancelled=true;cancellation.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};session.addEventListener('abort',cleanup,{once:true});return()=>{session.removeEventListener('abort',cleanup);cleanup();};},[value,request]);
 return {peer,url:peer?(resolved?.value===value?resolved.url:''):value?resolveLocalMediaUrl(value,window.location.origin,Boolean(import.meta.env.DEV&&import.meta.env.VITE_LYRA_LOCAL_MEDIA==='1')):'',busy:status.value===value&&status.busy,error:status.value===value?status.message:'',receive:()=>setRequest(r=>({value,count:r.count+1}))};
}
