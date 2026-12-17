/** Client-side fragmentation over the existing text SEND_CHAT protocol.
 * No new server event. Only personal offer/answer packets are fragmented. */
export const CALL_PREFIX = 'LYRA_CALL_V1:';
const PART = 'sdp-part';
const CHUNK = 3000;
const MAX_PARTS = 32;
const TTL = 120_000;
const MAX_TRANSFERS = 24;
const MAX_WIRE = 10_000;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const validId = (v: unknown): v is string => typeof v === 'string' && /^[\w:-]{1,128}$/.test(v);
export function encodeCallFrames(data: Record<string, unknown>, at: number, transferId: string): string[] {
  const payload = {...data, at};
  const raw = CALL_PREFIX + JSON.stringify(payload);
  if (raw.length <= CHUNK || !['offer','answer'].includes(String(data.type))) {
    if (raw.length > MAX_WIRE) throw new Error('Tín hiệu cuộc gọi vượt giới hạn 10000 ký tự.');
    return [raw];
  }
  if (!validId(data.callId) || !validId(transferId)) throw new Error('Định danh cuộc gọi không hợp lệ.');
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  if (bytes.length > 72_000) throw new Error('SDP cuộc gọi quá lớn.');
  const base64 = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
  const total = Math.ceil(base64.length / CHUNK);
  if (total > MAX_PARTS) throw new Error('SDP cuộc gọi quá lớn.');
  return Array.from({length:total}, (_,index) => CALL_PREFIX + JSON.stringify({type:PART,callId:data.callId,transferId,at,index,total,chunk:base64.slice(index*CHUNK,(index+1)*CHUNK)}));
}

type Transfer = {at:number; total:number; parts:Map<number,string>};
export function createCallFrameDecoder() {
  const pending = new Map<string,Transfer>();
  const completed = new Map<string,number>();
  return (sender:string, text:string, now=Date.now()):Record<string,unknown>|null => {
    if (!text.startsWith(CALL_PREFIX) || text.length > MAX_WIRE) return null;
    let packet:unknown;
    try {packet=JSON.parse(text.slice(CALL_PREFIX.length));} catch {return null;}
    if (!record(packet) || !validId(packet.callId) || typeof packet.at!=='number' || !Number.isFinite(packet.at) || Math.abs(now-packet.at)>TTL) return null;
    if (packet.type!==PART) return packet;
    for (const [key,entry] of pending) if (Math.abs(now-entry.at)>TTL) pending.delete(key);
    for (const [key,at] of completed) if (Math.abs(now-at)>TTL) completed.delete(key);
    const {callId,transferId,at,index,total,chunk}=packet;
    if (!validId(transferId) || typeof index!=='number' || !Number.isInteger(index) || typeof total!=='number' || !Number.isInteger(total) || total<2 || total>MAX_PARTS || index<0 || index>=total || typeof chunk!=='string' || !chunk.length || chunk.length>CHUNK || !/^[A-Za-z0-9+/]+={0,2}$/.test(chunk)) return null;
    const key=JSON.stringify([sender.toLowerCase(),callId,transferId]);
    if (completed.has(key)) return null;
    let entry=pending.get(key);
    if (!entry) {
      if (pending.size>=MAX_TRANSFERS) return null;
      entry={at,total,parts:new Map()};pending.set(key,entry);
    }
    if (entry.at!==at || entry.total!==total || (entry.parts.has(index)&&entry.parts.get(index)!==chunk)) {pending.delete(key);return null;}
    entry.parts.set(index,chunk);
    if (entry.parts.size!==total) return null;
    pending.delete(key);
    try {
      const joined=Array.from({length:total},(_,i)=>entry.parts.get(i)).join('');
      const decoded:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(joined),c=>c.charCodeAt(0))));
      if (!record(decoded)||decoded.callId!==callId||decoded.at!==at||!['offer','answer'].includes(String(decoded.type))||!record(decoded.sdp)||decoded.sdp.type!==decoded.type||typeof decoded.sdp.sdp!=='string') return null;
      if(completed.size>=128)completed.delete(completed.keys().next().value!);
      completed.set(key,at);return decoded;
    }catch{return null;}
  };
}
