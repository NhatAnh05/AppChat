import type {ChatMessage} from '../types/chat.ts';
import {parseChatTime} from '../utils/chatTime.ts';
export const messageDisplayId=(m:ChatMessage)=>m.displayId??m.reconciledLiveId??m.id;
export function compareMessageDisplay(a:ChatMessage,b:ChatMessage):number {
 const time=(m:ChatMessage)=>{const t=parseChatTime(m.orderAt??m.createdAt);return Number.isFinite(t)?t:0;};
 const delta=time(a)-time(b);if(delta)return delta;
 const left=messageDisplayId(a),right=messageDisplayId(b);return left<right?-1:left>right?1:0;
}
