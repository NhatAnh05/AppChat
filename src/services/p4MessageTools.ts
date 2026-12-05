import type { ChatMessage } from '../types/chat.ts';
import { findLoadedMessages, normalizeSearch, humanText } from './messageWorkspace.ts';
import { parseMediaCollection } from './mediaMessage.ts';
import { parseChatTime } from '../utils/chatTime.ts';

export type MessagePreferences = { hidden: string[]; pinned: string[] };
export const emptyPreferences = (): MessagePreferences => ({hidden: [], pinned: []});
const storageKey = (user: string) => `lyra:p4-message-tools:v1:${encodeURIComponent(user)}`;
export const stableMessage = (m: ChatMessage) => Boolean(m.id) && !/^(local|live|ack|unverified):/.test(m.id);
export const preferenceKey = (m: Pick<ChatMessage,'chatId'|'id'>) => JSON.stringify([m.chatId, m.id]);
const belongsTo = (key: string, chatId: string) => { try {const value: unknown = JSON.parse(key); return Array.isArray(value) && value[0] === chatId;} catch {return false;} };
function validKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((key): key is string => {
    if (typeof key !== 'string' || key.length > 2048) return false;
    try {const pair: unknown = JSON.parse(key); return Array.isArray(pair) && pair.length===2 && pair.every(v=>typeof v==='string'&&v.length>0);} catch {return false;}
  }))].slice(0, 5000);
}
export function readPreferences(user: string, storage?: Pick<Storage,'getItem'>): MessagePreferences {
  try {const raw = JSON.parse((storage??globalThis.localStorage).getItem(storageKey(user))??'null'); return {hidden:validKeys(raw?.hidden),pinned:validKeys(raw?.pinned)};} catch {return emptyPreferences();}
}
export function savePreferences(user: string, prefs: MessagePreferences, storage?: Pick<Storage,'setItem'>): void {
  (storage??globalThis.localStorage).setItem(storageKey(user), JSON.stringify(prefs));
}
export function isHidden(m: ChatMessage, prefs: MessagePreferences): boolean {
  return prefs.hidden.includes(preferenceKey(m)) || Boolean(m.historyMatchId && prefs.hidden.includes(preferenceKey({chatId:m.chatId,id:m.historyMatchId})));
}
export const isPinned = (m: ChatMessage, prefs: MessagePreferences) => prefs.pinned.includes(preferenceKey(m));
export function updatePreferences(prefs: MessagePreferences, m: ChatMessage, action: 'hide'|'pin'): MessagePreferences {
  if (!stableMessage(m)) throw new Error('Hãy chờ tin nhắn có định danh máy chủ.');
  const key=preferenceKey(m);
  if (action==='hide') {
    if (prefs.hidden.includes(key)) return prefs;
    if (prefs.hidden.length>=5000) throw new Error('Đã đạt giới hạn ẩn cục bộ. Hãy khôi phục tin đã ẩn.');
    return {hidden:[...prefs.hidden,key],pinned:prefs.pinned.filter(k=>k!==key)};
  }
  if (isHidden(m,prefs)) throw new Error('Không thể ghim tin nhắn đã ẩn.');
  if (prefs.pinned.includes(key)) return {...prefs,pinned:prefs.pinned.filter(k=>k!==key)};
  if (prefs.pinned.length>=5000) throw new Error('Đã đạt giới hạn ghim cục bộ.');
  return {...prefs,pinned:[...prefs.pinned,key]};
}
export const hiddenCount = (prefs: MessagePreferences, chatId: string) => prefs.hidden.filter(k=>belongsTo(k,chatId)).length;
export const restoreHidden = (prefs: MessagePreferences, chatId: string): MessagePreferences => ({...prefs,hidden:prefs.hidden.filter(k=>!belongsTo(k,chatId))});
export type SearchFilters = {sender: string; from: string; to: string; kind: 'all'|'text'|'image'|'video'|'audio'|'file'|'sticker'};
export const emptyFilters = (): SearchFilters => ({sender:'',from:'',to:'',kind:'all'});
export const hasFilters = (f:SearchFilters) => Boolean(f.sender||f.from||f.to||f.kind!=='all');
export function filterMessages(messages: ChatMessage[], query: string, f: SearchFilters): ChatMessage[] {
  if (f.from && f.to && f.from>f.to) return [];
  const from = f.from ? Date.parse(`${f.from}T00:00:00+07:00`) : -Infinity;
  const to = f.to ? Date.parse(`${f.to}T00:00:00+07:00`)+86400000 : Infinity;
  const sender=normalizeSearch(f.sender);
  return findLoadedMessages(messages,query).filter(m=>{
    if(sender && !normalizeSearch(`${m.senderName??''} ${m.senderId}`).includes(sender))return false;
    if(f.from||f.to){const time=parseChatTime(m.createdAt);if(!Number.isFinite(time)||!(time>=from&&time<to))return false;}
    if(f.kind==='all')return true;
    const media=parseMediaCollection(humanText(m));
    return f.kind==='text' ? !media : Boolean(media?.items.some(i=>i.kind===f.kind||(f.kind==='image'&&i.kind==='gif')));
  });
}
export function sendStatusLabel(m: ChatMessage): string | undefined {
  if(m.sendStatus==='pending')return 'Đang gửi…';
  if(m.sendStatus==='failed')return 'Gửi thất bại';
  if(m.sendStatus==='confirmed')return 'Máy chủ đã xác nhận';
  if(m.sendStatus==='unconfirmed')return m.historyMatchId===m.id?'Có trong lịch sử máy chủ · chưa có ACK':'Chưa xác nhận — kiểm tra lịch sử trước khi gửi lại';
  if(stableMessage(m)&&m.historyPage!==undefined)return 'Có trong lịch sử máy chủ';
}
