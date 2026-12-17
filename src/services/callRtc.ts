/** TURN credentials in a Vite bundle are visible to clients. Only use
 * restricted, short-lived classroom credentials, never a provider secret. */
export function callIceConfiguration(env:Record<string,unknown> = {}): RTCConfiguration {
  const iceServers:RTCIceServer[]=[{urls:'stun:stun.l.google.com:19302'}];
  const urls=typeof env.VITE_RTC_TURN_URLS==='string'?env.VITE_RTC_TURN_URLS.split(',').map(x=>x.trim()).filter(x=>/^turns?:[^\s]+$/i.test(x)):[];
  const username=env.VITE_RTC_TURN_USERNAME, credential=env.VITE_RTC_TURN_CREDENTIAL;
  if(urls.length&&typeof username==='string'&&username&&typeof credential==='string'&&credential)iceServers.push({urls,username,credential});
  return {iceServers, bundlePolicy:'max-bundle'};
}

/** Serialize description and candidate mutations. ICE arriving before SDP is
 * held, not dropped. The owning call supplies a lifetime check after awaits. */
export function createCallNegotiation(conn:RTCPeerConnection, isCurrent:()=>boolean, send:(packet:Record<string,unknown>)=>Promise<void>, onIceError:()=>void) {
  let tail:Promise<void>=Promise.resolve();
  let localSent=false;
  let localQueue:RTCIceCandidateInit[]=[];
  let remoteQueue:RTCIceCandidateInit[]=[];
  let remoteApplied=false;
  const check=()=>{if(!isCurrent())throw new Error('Cuộc gọi đã kết thúc.');};
  function enqueue(work:()=>Promise<void>) {const next=tail.then(async()=>{check();await work();});tail=next.catch(()=>{});return next;}
  async function add(candidate:RTCIceCandidateInit){check();try{await conn.addIceCandidate(candidate);}catch{if(isCurrent())onIceError();}check();}
  async function describe(kind:'offer'|'answer') {
    check();const desc=kind==='offer'?await conn.createOffer():await conn.createAnswer();check();
    await conn.setLocalDescription(desc);check();
    const sdp=conn.localDescription;if(!sdp?.sdp)throw new Error('Không tạo được SDP cuộc gọi.');
    await send({type:kind,sdp:{type:sdp.type,sdp:sdp.sdp}});check();
    localSent=true;
    const queue=localQueue;localQueue=[];
    for(const candidate of queue){check();await send({type:'ice',candidate});}
  }
  return {
    offer:()=>enqueue(()=>describe('offer')),
    description:(sdp:RTCSessionDescriptionInit)=>enqueue(async()=>{
      if(remoteApplied)return; // one initial negotiation; duplicate packets must not reset it
      if(sdp.type==='offer'&&conn.signalingState!=='stable'||sdp.type==='answer'&&conn.signalingState!=='have-local-offer')return;
      await conn.setRemoteDescription(sdp);check();remoteApplied=true;
      const queue=remoteQueue;remoteQueue=[];
      for(const candidate of queue)await add(candidate);
      if(sdp.type==='offer')await describe('answer');
    }),
    localCandidate:(candidate:RTCIceCandidateInit)=>{
      if(!isCurrent())return Promise.resolve();
      if(!localSent){if(localQueue.length<128)localQueue.push(candidate);return Promise.resolve();}
      return enqueue(()=>send({type:'ice',candidate}));
    },
    remoteCandidate:(candidate:RTCIceCandidateInit)=>enqueue(async()=>{
      if(!remoteApplied){if(remoteQueue.length<128)remoteQueue.push(candidate);return;}
      await add(candidate);
    }),
  };
}
