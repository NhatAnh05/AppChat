import {mediaConstraints} from "../services/userPreferences";
import {addNotice} from "../services/notificationCenter";
import {saveCall} from '../services/callHistory';
import {sendCallPacket,subscribeCallPackets} from '../services/callTransport';
import {websocketService} from '../services/websocket';
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {claimCall,releaseCall} from '../services/callEvents';
import type {CallMode,CallRequest} from '../services/callEvents';
import {callIceConfiguration,createCallNegotiation} from '../services/callRtc';
import {currentSessionSignal} from '../services/sessionScope';
import {clientId} from '../utils/clientId';

type Signal = {type:string; callId?:string; from?:string; to?:string; mode?:CallMode; message?:string; sdp?:RTCSessionDescriptionInit; candidate?:RTCIceCandidateInit};
type State = {status:'idle'|'incoming'|'ringing'|'permission'|'connecting'|'active';callId?:string;peer?:string;mode?:CallMode;error?:string;permissionFor?:'self'|'peer'};
const idle:State={status:'idle'};
const CONNECTION_TIMEOUT = 45_000;
const SIGNAL_RECOVERY_TIMEOUT = 20_000;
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
  const [connectionState,setConnectionState]=useState<RTCPeerConnectionState>('new');
  const [playbackBlocked,setPlaybackBlocked]=useState(false);
  const [remoteVideoReady,setRemoteVideoReady]=useState(false);

  const pc=useRef<RTCPeerConnection|null>(null);
  const local=useRef<MediaStream|null>(null);
  const remote=useRef<MediaStream|null>(null);
  const localVideo=useRef<HTMLVideoElement|null>(null);
  const remoteVideo=useRef<HTMLVideoElement|null>(null);
  const remoteAudio=useRef<HTMLAudioElement|null>(null);
  const current=useRef<State>(idle);
  const pendingIce=useRef<RTCIceCandidateInit[]>([]);
  const negotiation=useRef<ReturnType<typeof createCallNegotiation>|null>(null);
  const callLifetime=useRef<AbortController|null>(null);
  const connectionTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const signalTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const iceFailure=useRef(false);

  const ringingTimeout=useRef<ReturnType<typeof setTimeout>|null>(null);
  const mediaPermissionTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const mounted=useRef(true);

  const update=useCallback((next:State)=>{current.current=next;setState(next);},[]);
  const beginLifetime=useCallback(()=>{callLifetime.current?.abort();callLifetime.current=new AbortController();iceFailure.current=false;},[]);
  const signal=useCallback((data:Record<string,unknown>,cancellable=true)=>{
    const to=typeof data.to==='string'?data.to:current.current.peer;
    if(!to)return Promise.reject(new Error('Không xác định được người nhận cuộc gọi.'));
    return sendCallPacket(to,data,cancellable?callLifetime.current?.signal:undefined);
  },[]);
  const stopMedia=useCallback(()=>{
    callLifetime.current?.abort();callLifetime.current=null;negotiation.current=null;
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
    if(connectionTimer.current)clearTimeout(connectionTimer.current);
    connectionTimer.current=null;
    if(signalTimer.current)clearTimeout(signalTimer.current);
    signalTimer.current=null;
    setMuted(false);setCameraOff(false);setMediaReady(false);setConnectionState('new');setPlaybackBlocked(false);setRemoteVideoReady(false);
  },[]);
  const end=useCallback((notify=true)=>{
    const active=current.current;
    if(active.callId&&active.peer&&active.mode)saveCall(username,{id:active.callId,peer:active.peer,mode:active.mode,at:Date.now(),seconds:started.current?Math.floor((Date.now()-started.current)/1000):0,result:started.current?'Hoàn thành':active.status==='incoming'&&!notify?'Cuộc gọi nhỡ':'Chưa kết nối'});
    if(notify && active.callId && websocketService.isAuthenticated())void signal({type:'hangup',callId:active.callId},false).catch(()=>{});
    stopMedia();update(idle);
  },[username,signal,stopMedia,update]);
  const fail=useCallback((message:string)=>{end();update({...idle,error:message});},[end,update]);
  const failCurrent=(callId:string,error:unknown)=>{if(current.current.callId===callId)fail(mediaError(error));};
  const startConnectionTimer=(callId:string)=>{
    if(connectionTimer.current)clearTimeout(connectionTimer.current);
    connectionTimer.current=setTimeout(()=>{
      if(current.current.callId!==callId||current.current.status!=='connecting')return;
      const conn=pc.current;
      const reason=!conn?.remoteDescription?'Chưa nhận đủ SDP từ đối phương.':iceFailure.current?'Không thiết lập được ICE với đối phương.':'Không thiết lập được đường truyền WebRTC.';
      fail(reason+' Hãy thử cùng mạng hoặc cấu hình TURN cho mạng khác nhau.');
    },CONNECTION_TIMEOUT);
  };
  const playRemote=useCallback(async()=>{
    const stream=remote.current;const conn=pc.current;
    if(!stream||!conn)return;
    const elements:HTMLMediaElement[]=[];
    if(remoteAudio.current&&stream.getAudioTracks().length)elements.push(remoteAudio.current);
    if(remoteVideo.current&&stream.getVideoTracks().length)elements.push(remoteVideo.current);
    const results=await Promise.allSettled(elements.map(async el=>{if(el.srcObject!==stream)el.srcObject=stream;await el.play();}));
    if(pc.current===conn&&remote.current===stream)setPlaybackBlocked(results.some(result=>result.status==='rejected'));
  },[]);
  const getMedia=async(mode:CallMode)=>{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Trình duyệt cần HTTPS hoặc localhost để sử dụng micro/camera.');
    const stream=await navigator.mediaDevices.getUserMedia(mediaConstraints(username,mode==='video'));
    return stream;
  };
  const createPeer=async(mode:CallMode,callId:string)=>{
    const stream=await getMedia(mode);
    if(!mounted.current || current.current.callId!==callId || callLifetime.current?.signal.aborted){stream.getTracks().forEach(t=>t.stop());throw new Error('Cuộc gọi đã kết thúc.');}
    local.current=stream;
    if(localVideo.current){localVideo.current.srcObject=stream;void localVideo.current.play().catch(()=>{});}
    setMediaReady(true);
    const conn=new RTCPeerConnection(callIceConfiguration(import.meta.env));
    pc.current=conn;
    const lifetime=callLifetime.current;
    const live=()=>pc.current===conn&&current.current.callId===callId&&!!lifetime&&!lifetime.signal.aborted;
    const transport=async(data:Record<string,unknown>)=>{if(!live())throw new Error('Cuộc gọi đã kết thúc.');await signal({...data,callId});};
    const exchange=createCallNegotiation(conn,live,transport,()=>{iceFailure.current=true;});negotiation.current=exchange;
    const incoming=new MediaStream();remote.current=incoming;
    stream.getTracks().forEach(track=>conn.addTrack(track,stream));
    conn.ontrack=e=>{
      if(!live())return;
      if(!incoming.getTracks().some(t=>t.id===e.track.id))incoming.addTrack(e.track);
      if(e.track.kind==='video'){
        setRemoteVideoReady(!e.track.muted);
        e.track.onmute=()=>{if(live())setRemoteVideoReady(false);};
      }
      e.track.onunmute=()=>{if(live()){if(e.track.kind==='video')setRemoteVideoReady(true);void playRemote();}};
      void playRemote();
    };
    conn.onicecandidate=e=>{if(live()&&e.candidate)void exchange.localCandidate(e.candidate.toJSON()).catch(err=>failCurrent(callId,err));};
    const updateConnection=()=>{
      if(!live())return;
      setConnectionState(conn.connectionState);
      const connected=conn.connectionState==='connected'||(!conn.connectionState&&['connected','completed'].includes(conn.iceConnectionState));
      if(connected){
        if(connectionTimer.current)clearTimeout(connectionTimer.current);connectionTimer.current=null;
        if(current.current.status!=='active')update({...current.current,status:'active'});
        void playRemote();
      }else if(conn.connectionState==='failed'||conn.iceConnectionState==='failed'||conn.connectionState==='closed'){
        failCurrent(callId,new Error('Kết nối WebRTC thất bại. Mạng có thể cần máy chủ TURN.'));
      }else if(conn.connectionState==='disconnected'||conn.iceConnectionState==='disconnected'){
        if(current.current.status==='active'){update({...current.current,status:'connecting'});startConnectionTimer(callId);}
      }
    };
    conn.onconnectionstatechange=updateConnection;
    conn.oniceconnectionstatechange=updateConnection;
    for(const candidate of pendingIce.current.splice(0))void exchange.remoteCandidate(candidate).catch(err=>failCurrent(callId,err));
    return exchange;
  };
  const onSignal=async(msg:Signal)=>{
    const active=current.current;
    if(msg.type==='error'){if(active.status!=='idle')fail(msg.message||'Không thể thiết lập cuộc gọi.');else update({...idle,error:msg.message});return;}
    if(msg.type==='incoming' && msg.callId && msg.from && msg.mode){
      if(active.callId===msg.callId)return;
      if(active.status!=='idle'||!claimCall('personal')){void signal({type:'reject',callId:msg.callId,to:msg.from},false).catch(()=>{});return;}
      beginLifetime();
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
        if(ringingTimeout.current)clearTimeout(ringingTimeout.current);ringingTimeout.current=null;
        update({...active,status:'connecting'});startConnectionTimer(msg.callId);
        const exchange=await createPeer(active.mode,msg.callId);
        if(current.current.callId!==msg.callId)return;
        await exchange.offer();
      }
      else if((msg.type==='offer'||msg.type==='answer') && msg.sdp && negotiation.current){
        if(msg.sdp.type!==msg.type)return;
        await negotiation.current.description(msg.sdp);
      }
      else if(msg.type==='ice' && msg.candidate){
        if(negotiation.current)await negotiation.current.remoteCandidate(msg.candidate);
        else if(pendingIce.current.length<128)pendingIce.current.push(msg.candidate);
      }
    }catch(err){failCurrent(msg.callId,err);}
  };
  const onSignalRef=useRef(onSignal);
  // Update after commit, before WebSocket callbacks observe the new render.
  useLayoutEffect(()=>{onSignalRef.current=onSignal;});
  useEffect(()=>{
    mounted.current=true;
    const session=currentSessionSignal();
    const abort=()=>{stopMedia();update(idle);};
    session.addEventListener('abort',abort,{once:true});
    const sync=()=>{
      // Re-authentication for the uncorrelated chat ACK channel intentionally
      // replaces the socket. That is not a logout or a WebRTC failure.
      if(websocketService.isAuthenticated()){if(signalTimer.current)clearTimeout(signalTimer.current);signalTimer.current=null;return;}
      if(current.current.status==='idle'||signalTimer.current)return;
      const callId=current.current.callId;
      signalTimer.current=setTimeout(()=>{signalTimer.current=null;if(!websocketService.isAuthenticated()&&current.current.callId===callId){stopMedia();update({...idle,error:'Đã mất kết nối máy chủ cuộc gọi.'});}},SIGNAL_RECOVERY_TIMEOUT);
    };
    const offStatus=websocketService.onStatus(sync);
    const off=subscribeCallPackets(username,p=>{if(!session.aborted)void onSignalRef.current(p as Signal);});
    return()=>{mounted.current=false;session.removeEventListener('abort',abort);off();offStatus();stopMedia();current.current=idle;};
  },[username,stopMedia,update]);
  useEffect(()=>{
    const onStart=(evt:Event)=>{
      const {to,mode}=(evt as CustomEvent<CallRequest>).detail;
      if(!websocketService.isAuthenticated()){update({...idle,error:'Chưa kết nối máy chủ giảng viên.'});return;}
      if(current.current.status!=='idle'){update({...current.current,error:'Bạn đang có một cuộc gọi.'});return;}
      if(to.trim().toLowerCase()===username.trim().toLowerCase()){update({...idle,error:'Không thể tự gọi cho chính mình.'});return;}
      if(!claimCall('personal')){update({...idle,error:'Bạn đang có cuộc gọi nhóm.'});return;}
      const callId=clientId();beginLifetime();update({status:'ringing',peer:to,mode,callId});
      void signal({type:'invite',to,mode,callId}).catch(err=>{if(current.current.callId===callId)fail(mediaError(err));});
      ringingTimeout.current=setTimeout(()=>{if(current.current.callId===callId)fail('Không có người nhận cuộc gọi.');},45000);
    };
    window.addEventListener('lyra:start-call',onStart);
    return()=>window.removeEventListener('lyra:start-call',onStart);
  },[username,signal,update,fail,beginLifetime]);
  const accept=async()=>{
    const active=current.current;
    if(active.status!=='incoming'||!active.callId||!active.mode)return;
    if(ringingTimeout.current)clearTimeout(ringingTimeout.current);ringingTimeout.current=null;
    update({...active,status:'permission',permissionFor:'self'});
    const callId=active.callId;
    mediaPermissionTimer.current=setTimeout(()=>{if(current.current.callId===callId&&current.current.status==='permission')fail('Chưa cấp quyền micro/camera.');},60000);
    try {
      // Start getUserMedia in the click gesture (important on iOS).
      const peerPromise=createPeer(active.mode,callId);
      void signal({type:'preparing',callId}).catch(err=>failCurrent(callId,err));
      await peerPromise;
      if(current.current.callId===callId){
        if(mediaPermissionTimer.current)clearTimeout(mediaPermissionTimer.current);mediaPermissionTimer.current=null;
        update({...current.current,status:'connecting'});startConnectionTimer(callId);
        await signal({type:'accept',callId});
      }
    }catch(err){failCurrent(callId,err);}
  };
  const reject=()=>{if(current.current.callId)void signal({type:'reject',callId:current.current.callId},false).catch(()=>{});update({...current.current,status:'ringing'});end(false);};
  const toggleMic=()=>{const next=!muted;local.current?.getAudioTracks().forEach(t=>t.enabled=!next);setMuted(next);};
  const toggleVideo=()=>{const next=!cameraOff;local.current?.getVideoTracks().forEach(t=>t.enabled=!next);setCameraOff(next);};
  const changeOutput=async(id:string)=>{try{const el=(remoteAudio.current??remoteVideo.current) as (HTMLMediaElement & {setSinkId?:(id:string)=>Promise<void>})|null;if(!el?.setSinkId)throw new Error('Trình duyệt không hỗ trợ đổi loa.');await el.setSinkId(id)}catch(e){update({...current.current,error:mediaError(e)})}};
  const changeDevice=async(kind:'audio'|'video',id:string)=>{try{const stream=await navigator.mediaDevices.getUserMedia(kind==='audio'?{audio:{deviceId:{exact:id}}}:{video:{deviceId:{exact:id}}});const track=stream.getTracks()[0];const sender=pc.current?.getSenders().find(x=>x.track?.kind===kind);if(!sender||!local.current){track.stop();return}try{await sender.replaceTrack(track)}catch(e){track.stop();throw e}track.enabled=kind==='audio'?!muted:!cameraOff;local.current.getTracks().filter(t=>t.kind===kind).forEach(t=>{local.current?.removeTrack(t);t.stop()});local.current.addTrack(track);if(localVideo.current)localVideo.current.srcObject=local.current;}catch(e){update({...current.current,error:mediaError(e)})}};
  const share=async()=>{try{const sender=pc.current?.getSenders().find(x=>x.track?.kind==='video');if(!sender)return;const restore=async()=>{await sender.replaceTrack(local.current?.getVideoTracks()[0]??null);screen.current?.getTracks().forEach(t=>t.stop());screen.current=null;setSharing(false)};if(screen.current){await restore();return}const stream=await navigator.mediaDevices.getDisplayMedia({video:true});if(!pc.current){stream.getTracks().forEach(t=>t.stop());return}screen.current=stream;try{await sender.replaceTrack(stream.getVideoTracks()[0])}catch(e){stream.getTracks().forEach(t=>t.stop());screen.current=null;throw e}stream.getVideoTracks()[0].onended=()=>{void restore().catch(()=>{})};setSharing(true)}catch(e){update({...current.current,error:mediaError(e)})}};
  const statusLabel={incoming:'đang gọi cho bạn',ringing:'Đang đổ chuông...',permission:'Đang chờ cấp quyền micro/camera...',connecting:'Đang kết nối...',active:'Đang trong cuộc gọi',idle:''};
  return <>
    {state.status!=='idle' && <div className="lyra-overlay lyra-call-overlay" role="presentation">
      <section className="lyra-live-call" role="dialog" aria-modal="true" aria-label="Cuộc gọi LyraChat">
        <div className="lyra-live-head"><div className="lyra-call-avatar">{state.peer?.slice(0,2).toUpperCase()}</div><h2>{state.peer}</h2><p>{state.status==='incoming'?`${state.mode==='video'?'Video call':'Cuộc gọi thoại'} ${statusLabel.incoming}`:statusLabel[state.status]}</p></div>
        {state.status==='active' && <p>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')} · {connectionState}</p>}
        {state.error && <p role="alert">{state.error}</p>}
        {state.status==='active' && <div className="lyra-call-controls"><label>Loa <select defaultValue="" onChange={e=>void changeOutput(e.target.value)}><option value="" disabled>Chọn loa</option>{devices.filter(d=>d.kind==='audiooutput').map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||'Loa'}</option>)}</select></label><label>Microphone <select onChange={e=>void changeDevice('audio',e.target.value)} defaultValue=""><option value="" disabled>Chọn thiết bị</option>{devices.filter(d=>d.kind==='audioinput').map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||'Microphone'}</option>)}</select></label>{state.mode==='video'&&<><label>Camera <select defaultValue="" disabled={sharing} onChange={e=>void changeDevice('video',e.target.value)}><option value="" disabled>Chọn camera</option>{devices.filter(d=>d.kind==='videoinput').map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||'Camera'}</option>)}</select></label><button onClick={()=>void share()}>{sharing?'Dừng chia sẻ':'Chia sẻ màn hình'}</button></>}</div>}
        {state.status==='permission' && <p className="lyra-call-hint">{state.permissionFor==='peer' ? 'Người nhận đang cấp quyền micro/camera trong trình duyệt.' : 'Hãy chọn Cho phép (Allow) trong trình duyệt để tiếp tục cuộc gọi.'}</p>}
        {state.mode==='video' && <div className="lyra-call-videos"><video ref={remoteVideo} autoPlay playsInline muted className="lyra-remote-video"/>{!remoteVideoReady&&<span className="lyra-remote-video-hint">Đang chờ hình ảnh đối phương…</span>}<video ref={localVideo} autoPlay playsInline muted className="lyra-local-video"/></div>}
        {(state.mode==='voice'||state.mode==='video') && <audio ref={remoteAudio} autoPlay playsInline/>}
        {playbackBlocked&&<div className="lyra-call-controls"><button type="button" onClick={()=>void playRemote()}>Bật âm thanh / hình ảnh đối phương</button></div>}
        {state.status==='incoming' ? <div className="lyra-call-controls"><button className="lyra-call-danger" onClick={reject}><i className="bi bi-telephone-x"/> Từ chối</button><button className="lyra-call-accept" onClick={()=>void accept()}><i className="bi bi-telephone"/> Trả lời</button></div> :
        <div className="lyra-call-controls"><button onClick={toggleMic} disabled={!mediaReady}><i className={`bi bi-mic${muted?'-mute':''}`}/>{muted?'Bật mic':'Tắt mic'}</button>{state.mode==='video' && <button onClick={toggleVideo} disabled={!mediaReady}><i className={`bi bi-camera-video${cameraOff?'-off':''}`}/>{cameraOff?'Bật camera':'Tắt camera'}</button>}<button className="lyra-call-danger" onClick={()=>end()}><i className="bi bi-telephone-x"/> Kết thúc</button></div>}
      </section>
    </div>}
    {state.error && state.status==='idle' && <div className="lyra-call-toast" role="alert"><span>{state.error}</span><button onClick={()=>update(idle)} aria-label="Đóng thông báo"><i className="bi bi-x"/></button></div>}

  </>;
}
