import type { ChatMessage } from '../types/chat.ts';
import { decodeChatContent } from './chatContentCodec.ts';
import { mediaTransmissionId } from './mediaTransmission.ts';
import { sameChatUser, type ServerChatMessage } from './serverMessage.ts';
import { parseChatTime } from '../utils/chatTime.ts';

const stableId=(id:unknown):boolean=>typeof id==='number'?Number.isSafeInteger(id):typeof id==='string'&&!!id.trim()&&!/^(live|ack|local|unverified):/.test(id);

/** API #13's broadcast does not promise either a DB ID or a timestamp.
 * A timestamp/content hash is not an occurrence ID: two legitimate sends can
 * have identical text in the same second. Only history can count such sends. */
export function roomBroadcastNeedsHistory(message:ServerChatMessage):boolean {
  return message.type===1&&!stableId(message.id)&&!mediaTransmissionId(decodeChatContent(message.mes));
}
export type RoomHistoryHint={sender:string;content:string;receivedAt:number};
export function roomHistoryHint(message:ServerChatMessage,receivedAt:number):RoomHistoryHint {
  return {sender:message.name,content:decodeChatContent(message.mes),receivedAt};
}
/** Only committed IDs in the same room, unknown before this burst, may produce
 * a new notification. Hint tuples are evidence to refresh, never message IDs. */
export function newRoomHistoryRows(rows:readonly ChatMessage[],chatId:string,known:ReadonlySet<string>,hints:readonly RoomHistoryHint[]):ChatMessage[] {
  const found=new Map<string,ChatMessage>();
  for(const row of rows){
    if(row.chatId!==chatId||row.type!==1||!stableId(row.id)||row.backupOriginalId||known.has(row.id))continue;
    if(!hints.some(h=>sameChatUser(h.sender,row.senderId)&&h.content===row.content&&Math.abs(parseChatTime(row.createdAt)-h.receivedAt)<=300_000))continue;
    found.set(row.id,row);
  }
  return [...found.values()];
}

type Result='done'|'retry'|'stop';
type Job=(hints:readonly RoomHistoryHint[],isActive:()=>boolean)=>Promise<Result>;
type Batch={hints:RoomHistoryHint[];job:Job;attempt:number};
type Entry={pending?:Batch;timer?:ReturnType<typeof setTimeout>;running:boolean};
/** Coalesce bursts by room. An event arriving during a read requests a new read.
 * Retry boundedly when another history fetch owns the request slot or the DB
 * has not caught up. No SEND_CHAT mutation is ever issued by this scheduler. */
export class RoomHistoryHintQueue {
  private rooms=new Map<string,Entry>();
  private readonly delay:number;
  private readonly retryDelays:readonly number[];
  constructor(delay=120,retryDelays:readonly number[]=[400,1000,2500,5000]){this.delay=delay;this.retryDelays=retryDelays;}
  enqueue(room:string,hint:RoomHistoryHint,job:Job):void {
    const key=room.trim().toLowerCase();
    let entry=this.rooms.get(key);
    if(!entry){if(this.rooms.size>=50)return;entry={running:false};this.rooms.set(key,entry);}
    if(!entry.pending)entry.pending={hints:[],job,attempt:0};
    const batch=entry.pending;
    if(!batch.hints.some(h=>sameChatUser(h.sender,hint.sender)&&h.content===hint.content))batch.hints.push(hint);
    if(batch.hints.length>200)batch.hints.shift();
    this.schedule(key,entry,this.delay);
  }
  private schedule(key:string,entry:Entry,delay:number):void {
    if(entry.running||entry.timer||!entry.pending)return;
    entry.timer=setTimeout(()=>{entry.timer=undefined;void this.run(key,entry);},delay);
  }
  private async run(key:string,entry:Entry):Promise<void> {
    if(this.rooms.get(key)!==entry||!entry.pending)return;
    const batch=entry.pending;entry.pending=undefined;entry.running=true;
    let result:Result='retry';
    try{result=await batch.job(batch.hints,()=>this.rooms.get(key)===entry);}catch{/* bounded read retry */}
    if(this.rooms.get(key)!==entry)return;
    entry.running=false;
    if(result==='stop'){this.discard(key);return;}
    if(entry.pending){
      if(result==='retry'&&batch.attempt<this.retryDelays.length){
        const next=entry.pending as Batch;
        for(const hint of next.hints)if(!batch.hints.some(h=>sameChatUser(h.sender,hint.sender)&&h.content===hint.content))batch.hints.push(hint);
        batch.hints=batch.hints.slice(-200);
        batch.attempt++;entry.pending=batch;
      }
      this.schedule(key,entry,this.delay);return;
    }
    if(result==='retry'&&batch.attempt<this.retryDelays.length){
      entry.pending=batch;this.schedule(key,entry,this.retryDelays[batch.attempt++]);return;
    }
    this.rooms.delete(key);
  }
  discard(room:string):void {
    const key=room.trim().toLowerCase();const entry=this.rooms.get(key);
    if(entry?.timer)clearTimeout(entry.timer);this.rooms.delete(key);
  }
  clear():void {for(const room of this.rooms.keys())this.discard(room);}
}
