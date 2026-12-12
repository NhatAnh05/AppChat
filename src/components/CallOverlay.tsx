import {mediaConstraints} from "../services/userPreferences";
import {addNotice} from "../services/notificationCenter";
import {saveCall} from '../services/callHistory';
import {sendCallPacket,subscribeCallPackets} from '../services/callTransport';
import {websocketService} from '../services/websocket';
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {claimCall,releaseCall} from '../services/callEvents';
import type {CallMode,CallRequest} from '../services/callEvents';

type Signal = {type:string; callId?:string; from?:string; to?:string; mode?:CallMode; message?:string; sdp?:RTCSessionDescriptionInit; candidate?:RTCIceCandidateInit};
type State = {status:'idle'|'incoming'|'ringing'|'permission'|'connecting'|'active';callId?:string;peer?:string;mode?:CallMode;error?:string;permissionFor?:'self'|'peer'};
const idle:State={status:'idle'};
const iceServers: RTCIceServer[] = [{urls:'stun:stun.l.google.com:19302'}];
const mediaError = (err:unknown) => err instanceof Error ? err.message : 'Không truy cập được micro/camera.';

export default function CallOverlay({username}:{username:string}) {
  const [state,setState]=useState<State>(idle);

  const [seconds,setSeconds]=useState(0);
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [sharing,setSharing]=useState(false);
  const screen=useRef<MediaStream|null>(null);
  const started=useRef(0);
  useEffect(()=>{if(state.status!=='active')return; if(!started.current)started.current=Date.now(); const tick=()=>setSeconds(Math.floor((Date.now()-started.current)/1000));tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer)},[state.status]);
  useEffect(()=>{if(state.status!=='active')return;void navigator.mediaDevices?.enumerateDevices().then(setDevices).catch(()=>{})},[state.status]);
  const [muted,setMuted]=useState(false);
  const [cameraOff,setCameraOff]=useState(false);
  const [mediaReady,setMediaReady]=useState(false);

  const pc=useRef<RTCPeerConnection|null>(null);
  const local=useRef<MediaStream|null>(null);
  const remote=useRef<MediaStream|null>(null);
  const localVideo=useRef<HTMLVideoElement|null>(null);
  const remoteVideo=useRef<HTMLVideoElement|null>(null);
  const remoteAudio=useRef<HTMLAudioElement|null>(null);
  const current=useRef<State>(idle);
  const pendingIce=useRef<RTCIceCandidateInit[]>([]);
  const ready=useRef(false);

  const ringingTimeout=useRef<ReturnType<typeof setTimeout>|null>(null);
  const mediaPermissionTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const mounted=useRef(true);

  const update=(next:State)=>{current.current=next;setState(next);};
  const signal=(data:Record<string,unknown>)=>{const to=typeof data.to==='string'?data.to:current.current.peer; if(to&&websocketService.isAuthenticated())void sendCallPacket(to,data).catch(()=>{ /* ACK may be absent; call timeout handles delivery uncertainty. */ });};
  const stopMedia=()=>{
    releaseCall("personal");
    const old=pc.current; pc.current=null;old?.close(); screen.current?.getTracks().forEach(t=>t.stop());screen.current=null;setSharing(false);setSeconds(0);started.current=0;
    local.current?.getTracks().forEach(t=>t.stop());local.current=null;
    remote.current?.getTracks().forEach(t=>t.stop());remote.current=null;
    if(localVideo.current)localVideo.current.srcObject=null;
    if(remoteVideo.current)remoteVideo.current.srcObject=null;
    if(remoteAudio.current)remoteAudio.current.srcObject=null;
    pendingIce.current=[];
    if(ringingTimeout.current)clearTimeout(ringingTimeout.current);
    ringingTimeout.current=null;
    if(mediaPermissionTimer.current)clearTimeout(mediaPermissionTimer.current);
    mediaPermissionTimer.current=null;
    setMuted(false);setCameraOff(false);setMediaReady(false);
  };
  const end=useCallback((notify=true)=>{
    const active=current.current;
    if(active.callId&&active.peer&&active.mode)saveCall(username,{id:active.callId,peer:active.peer,mode:active.mode,at:Date.now(),seconds:started.current?Math.floor((Date.now()-started.current)/1000):0,result:started.current?'Hoàn thành':active.status==='incoming'&&!notify?'Cuộc gọi nhỡ':'Chưa kết nối'});
    if(notify && active.callId)signal({type:'hangup',callId:active.callId});
    stopMedia();update(idle);
  },[username]);
  const fail=(message:string)=>{end();update({...idle,error:message});};
  const getMedia=async(mode:CallMode)=>{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Trình duyệt cần HTTPS hoặc localhost để sử dụng micro/camera.');
    const stream=await navigator.mediaDevices.getUserMedia(mediaConstraints(username,mode==='video'));
    return stream;
  };
  const createPeer=async(mode:CallMode,callId:string)=>{
    const stream=await getMedia(mode);
    if(!mounted.current || current.current.callId!==callId){stream.getTracks().forEach(t=>t.stop());throw new Error('Cuộc gọi đã kết thúc.');}
    local.current=stream;
    if(localVideo.current)localVideo.current.srcObject=stream;
    setMediaReady(true);
    const conn=new RTCPeerConnection({iceServers});
    pc.current=conn;
    const incoming=new MediaStream();remote.current=incoming;
    if(remoteVideo.current)remoteVideo.current.srcObject=incoming;
    if(remoteAudio.current)remoteAudio.current.srcObject=incoming;
    stream.getTracks().forEach(track=>conn.addTrack(track,stream));
    conn.ontrack=e=>{
      if(pc.current!==conn)return;
      e.streams[0]?.getTracks().forEach(track=>{if(!incoming.getTracks().some(t=>t.id===track.id))incoming.addTrack(track);});
      if(!e.streams[0] && !incoming.getTracks().some(t=>t.id===e.track.id))incoming.addTrack(e.track);
      if(remoteVideo.current)remoteVideo.current.srcObject=incoming;
      if(remoteAudio.current)remoteAudio.current.srcObject=incoming;
      if(current.current.callId===callId && conn.connectionState==='connected')update({...current.current,status:'active'});
    };
    conn.onicecandidate=e=>{if(e.candidate)signal({type:'ice',callId,candidate:e.candidate.toJSON()});};
    conn.onconnectionstatechange=()=>{
      if(pc.current!==conn)return;
      if(conn.connectionState==='connected' && current.current.callId===callId)update({...current.current,status:'active'});
      if(conn.connectionState==='disconnected' && current.current.callId===callId)update({...current.current,status:'connecting'});
      if(['failed','closed'].includes(conn.connectionState) && current.current.callId===callId)fail('Kết nối cuộc gọi bị gián đoạn. Có thể cần máy chủ TURN.');
    };
    return conn;
  };
  const applyIce=async()=>{
    if(!pc.current?.remoteDescription)return;
    const queue=pendingIce.current.splice(0);
    for(const candidate of queue){try{await pc.current?.addIceCandidate(candidate);}catch{/* ICE candidate incompatible */}}
  };
  const onSignal=async(msg:Signal)=>{
    const active=current.current;
    if(msg.type==='error'){if(active.status!=='idle')fail(msg.message||'Không thể thiết lập cuộc gọi.');else update({...idle,error:msg.message});return;}
    if(msg.type==='incoming' && msg.callId && msg.from && msg.mode){
      if(active.status!=='idle'||!claimCall('personal')){signal({type:'reject',callId:msg.callId,to:msg.from});return;}
      addNotice(username,{id:'call:'+msg.callId,kind:'call',title:`Cuộc gọi đến từ ${msg.from}`,chatId:msg.from});update({status:'incoming',callId:msg.callId,peer:msg.from,mode:msg.mode});ringingTimeout.current=setTimeout(()=>{if(current.current.callId===msg.callId&&current.current.status==='incoming'){end(false);update({...idle,error:'Cuộc gọi nhỡ từ '+msg.from});}},45000);return;
    }
    if(msg.type==='ringing' && active.status==='ringing' && msg.callId){
      update({...active,callId:msg.callId});
      ringingTimeout.current=setTimeout(()=>{if(current.current.callId===msg.callId)fail('Không có người nhận cuộc gọi.');},45000);
      return;
    }
    if(!msg.callId || active.callId!==msg.callId || msg.from?.toLowerCase()!==active.peer?.toLowerCase())return;
    try{
      if(msg.type==='reject'){end(false);update({...idle,error:'Người nhận đã từ chối cuộc gọi.'});}
      else if(msg.type==='hangup'){end(false);update({...idle,error:'Cuộc gọi đã kết thúc.'});}
      else if(msg.type==='preparing' && active.status==='ringing'){
        if(ringingTimeout.current)clearTimeout(ringingTimeout.current);
        ringingTimeout.current=null;
        update({...active,status:'permission',permissionFor:'peer'});
        ringingTimeout.current=setTimeout(()=>{if(current.current.callId===msg.callId)fail('Người nhận chưa cấp quyền micro/camera.');},60000);
      }
      else if(msg.type==='accept' && ['ringing','permission'].includes(active.status) && active.mode){
        if(ringingTimeout.current)clearTimeout(ringingTimeout.current);
        update({...active,status:'connecting'});
        const conn=await createPeer(active.mode,msg.callId);
        if(current.current.callId!==msg.callId){end(false);return;}
        const offer=await conn.createOffer();await conn.setLocalDescription(offer);
        signal({type:'offer',callId:msg.callId,sdp:conn.localDescription});
      }
      else if(msg.type==='offer' && msg.sdp && pc.current){
        await pc.current.setRemoteDescription(msg.sdp);await applyIce();
        const answer=await pc.current.createAnswer();await pc.current.setLocalDescription(answer);
        signal({type:'answer',callId:msg.callId,sdp:pc.current.localDescription});
      }
      else if(msg.type==='answer' && msg.sdp && pc.current){await pc.current.setRemoteDescription(msg.sdp);await applyIce();}
      else if(msg.type==='ice' && msg.candidate){
        if(pc.current?.remoteDescription)await pc.current.addIceCandidate(msg.candidate).catch(()=>{});
        else pendingIce.current.push(msg.candidate);
      }
    }catch(err){fail(mediaError(err));}
  };
  const onSignalRef=useRef(onSignal);
  // Update after commit, before WebSocket callbacks observe the new render.
  useLayoutEffect(()=>{onSignalRef.current=onSignal;});
  useEffect(()=>{
    mounted.current=true; ready.current=false;
    const sync=()=>{ready.current=websocketService.isAuthenticated();if(!ready.current&&current.current.status!=='idle'){stopMedia();update({...idle,error:'Đã mất kết nối máy chủ.'});}};
    sync();const offStatus=websocketService.onStatus(sync);
    const off=subscribeCallPackets(username,p=>{void onSignalRef.current(p as Signal);});
    return()=>{mounted.current=false;off();offStatus();stopMedia();current.current=idle;};
  },[username]);
  useEffect(()=>{
    const onStart=(evt:Event)=>{
      const {to,mode}=(evt as CustomEvent<CallRequest>).detail;
      if(!websocketService.isAuthenticated()){update({...idle,error:'Chưa kết nối máy chủ giảng viên.'});return;}
      if(current.current.status!=='idle'){update({...current.current,error:'Bạn đang có một cuộc gọi.'});return;}
      if(to===username){update({...idle,error:'Không thể tự gọi cho chính mình.'});return;}
      if(!claimCall('personal')){update({...idle,error:'Bạn đang có cuộc gọi nhóm.'});return;}
      const callId=crypto.randomUUID();update({status:'ringing',peer:to,mode,callId});
      signal({type:'invite',to,mode,callId});
      ringingTimeout.current=setTimeout(()=>{if(current.current.callId===callId)fail('Không có người nhận cuộc gọi.');},45000);
    };
    window.addEventListener('lyra:start-call',onStart);
    return()=>window.removeEventListener('lyra:start-call',onStart);
  },[username]);
  const accept=async()=>{
    const active=current.current;
    if(active.status!=='incoming'||!active.callId||!active.mode)return;
    if(ringingTimeout.current)clearTimeout(ringingTimeout.current);update({...active,status:'permission',permissionFor:'self'});
    signal({type:'preparing',callId:active.callId});
    try {await createPeer(active.mode,active.callId);if(current.current.callId===active.callId){update({...current.current,status:'connecting'});signal({type:'accept',callId:active.callId});}}
    catch(err){fail(mediaError(err));}
  };
  const reject=()=>{if(current.current.callId)signal({type:'reject',callId:current.current.callId});update({...current.current,status:'ringing'});end(false);};
  const toggleMic=()=>{const next=!muted;local.current?.getAudioTracks().forEach(t=>t.enabled=!next);setMuted(next);};
  const toggleVideo=()=>{const next=!cameraOff;local.current?.getVideoTracks().forEach(t=>t.enabled=!next);setCameraOff(next);};
  const changeOutput=async(id:string)=>{try{const el=(remoteVideo.current??remoteAudio.current) as (HTMLMediaElement & {setSinkId?:(id:string)=>Promise<void>})|null;if(!el?.setSinkId)throw new Error('Trình duyệt không hỗ trợ đổi loa.');await el.setSinkId(id)}catch(e){update({...current.current,error:mediaError(e)})}};
  const changeDevice=async(kind:'audio'|'video',id:string)=>{try{const stream=await navigator.mediaDevices.getUserMedia(kind==='audio'?{audio:{deviceId:{exact:id}}}:{video:{deviceId:{exact:id}}});const track=stream.getTracks()[0];const sender=pc.current?.getSenders().find(x=>x.track?.kind===kind);if(!sender||!local.current){track.stop();return}try{await sender.replaceTrack(track)}catch(e){track.stop();throw e}track.enabled=kind==='audio'?!muted:!cameraOff;local.current.getTracks().filter(t=>t.kind===kind).forEach(t=>{local.current?.removeTrack(t);t.stop()});local.current.addTrack(track);if(localVideo.current)localVideo.current.srcObject=local.current;}catch(e){update({...current.current,error:mediaError(e)})}};
  const share=async()=>{try{const sender=pc.current?.getSenders().find(x=>x.track?.kind==='video');if(!sender)return;const restore=async()=>{await sender.replaceTrack(local.current?.getVideoTracks()[0]??null);screen.current?.getTracks().forEach(t=>t.stop());screen.current=null;setSharing(false)};if(screen.current){await restore();return}const stream=await navigator.mediaDevices.getDisplayMedia({video:true});if(!pc.current){stream.getTracks().forEach(t=>t.stop());return}screen.current=stream;try{await sender.replaceTrack(stream.getVideoTracks()[0])}catch(e){stream.getTracks().forEach(t=>t.stop());screen.current=null;throw e}stream.getVideoTracks()[0].onended=()=>{void restore().catch(()=>{})};setSharing(true)}catch(e){update({...current.current,error:mediaError(e)})}};
  const statusLabel={incoming:'đang gọi cho bạn',ringing:'Đang đổ chuông...',permission:'Đang chờ cấp quyền micro/camera...',connecting:'Đang kết nối...',active:'Đang trong cuộc gọi',idle:''};
  return <>
    {state.status!=='idle' && <div className="lyra-overlay lyra-call-overlay" role="presentation">
      <section className="lyra-live-call" role="dialog" aria-modal="true" aria-label="Cuộc gọi LyraChat">
        <div className="lyra-live-head"><div className="lyra-call-avatar">{state.peer?.slice(0,2).toUpperCase()}</div><h2>{state.peer}</h2><p>{state.status==='incoming'?`${state.mode==='video'?'Video call':'Cuộc gọi thoại'} ${statusLabel.incoming}`:statusLabel[state.status]}</p></div>
        {state.status==='active' && <p>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')} · {pc.current?.connectionState}</p>}
        {state.error && <p role="alert">{state.error}</p>}
        {state.status==='active' && <div className="lyra-call-controls"><label>Loa <select defaultValue="" onChange={e=>void changeOutput(e.target.value)}><option value="" disabled>Chọn loa</option>{devices.filter(d=>d.kind==='audiooutput').map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||'Loa'}</option>)}</select></label><label>Microphone <select onChange={e=>void changeDevice('audio',e.target.value)} defaultValue=""><option value="" disabled>Chọn thiết bị</option>{devices.filter(d=>d.kind==='audioinput').map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||'Microphone'}</option>)}</select></label>{state.mode==='video'&&<><label>Camera <select defaultValue="" disabled={sharing} onChange={e=>void changeDevice('video',e.target.value)}><option value="" disabled>Chọn camera</option>{devices.filter(d=>d.kind==='videoinput').map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||'Camera'}</option>)}</select></label><button onClick={()=>void share()}>{sharing?'Dừng chia sẻ':'Chia sẻ màn hình'}</button></>}</div>}
        {state.status==='permission' && <p className="lyra-call-hint">{state.permissionFor==='peer' ? 'Người nhận đang cấp quyền micro/camera trong trình duyệt.' : 'Hãy chọn Cho phép (Allow) trong trình duyệt để tiếp tục cuộc gọi.'}</p>}
        {state.mode==='video' && <div className="lyra-call-videos"><video ref={remoteVideo} autoPlay playsInline className="lyra-remote-video"/><video ref={localVideo} autoPlay playsInline muted className="lyra-local-video"/></div>}
        {state.mode==='voice' && <audio ref={remoteAudio} autoPlay playsInline/>}
        {state.status==='incoming' ? <div className="lyra-call-controls"><button className="lyra-call-danger" onClick={reject}><i className="bi bi-telephone-x"/> Từ chối</button><button className="lyra-call-accept" onClick={()=>void accept()}><i className="bi bi-telephone"/> Trả lời</button></div> :
        <div className="lyra-call-controls"><button onClick={toggleMic} disabled={!mediaReady}><i className={`bi bi-mic${muted?'-mute':''}`}/>{muted?'Bật mic':'Tắt mic'}</button>{state.mode==='video' && <button onClick={toggleVideo} disabled={!mediaReady}><i className={`bi bi-camera-video${cameraOff?'-off':''}`}/>{cameraOff?'Bật camera':'Tắt camera'}</button>}<button className="lyra-call-danger" onClick={()=>end()}><i className="bi bi-telephone-x"/> Kết thúc</button></div>}
      </section>
    </div>}
    {state.error && state.status==='idle' && <div className="lyra-call-toast" role="alert"><span>{state.error}</span><button onClick={()=>update(idle)} aria-label="Đóng thông báo"><i className="bi bi-x"/></button></div>}

  </>;
}
