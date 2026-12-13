import { mediaTransmissionId } from './mediaTransmission.ts';
import type { ChatMessage } from '../types/chat';
import { parseChatTime } from '../utils/chatTime.ts';
import { parseInteraction } from './messageInteractions.ts';

export type UnreadLedger = {
  version: 1;
  initialized: boolean;
  initializedChats: string[];
  known: string[];
  unread: Record<string, string[]>;
  manualUnread?: string[];
  newestByChat?: Record<string, number>;
  /** Notification IDs already reconciled, including those later marked read. */
  handledNoticeIds?: string[];
};

const MAX_KNOWN = 12000;
const MAX_PER_CHAT = 300;
const MAX_HANDLED_NOTICES = 1000;
export const emptyUnreadLedger = (): UnreadLedger => ({version: 1, initialized: false, initializedChats: [], known: [], unread: {}});
const eligible=(message:ChatMessage)=>!message.id.startsWith('unverified:backup:')&&!['reaction','control'].includes(parseInteraction(message.content)?.kind??'')&&Boolean(message.content.trim());
const normalize = (value: string): string => value.trim().toLocaleLowerCase();
const hash = (text: string): string => {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
};

/** Include a content/time alias because an incoming WS message can later receive a server ID. */
export function messageKeys(message: ChatMessage): string[] {
  const chat = normalize(message.chatId);
  const sender = normalize(message.senderId);
  const createdAt = message.createdAt.trim();
  const contentFingerprint = hash(`${message.content.length}|${message.content}`);
  const bodyKey = `${chat}|${sender}|${createdAt}|${contentFingerprint}`;
  const mediaId=mediaTransmissionId(message.content);
  return [bodyKey, ...(message.id ? [`${chat}|id|${message.id}`] : []), ...(mediaId?[`${chat}|media|${sender}|${mediaId}|${contentFingerprint}`]:[])];
}

export function readUnreadLedger(account: string, storage?: Pick<Storage, 'getItem'>): UnreadLedger {
  const actualStorage = storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage);
  if (!actualStorage || !account.trim()) return emptyUnreadLedger();
  try {
    const raw = actualStorage.getItem(`lyra-unread-v1-${normalize(account)}`);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object') return emptyUnreadLedger();
    const state = parsed as Partial<UnreadLedger>;
    if (state.version !== 1 || typeof state.initialized !== 'boolean' ||
        !Array.isArray(state.known) || !Array.isArray(state.initializedChats) ||
        !state.unread || typeof state.unread !== 'object' || Array.isArray(state.unread)) return emptyUnreadLedger();
    const known = state.known.filter((entry): entry is string => typeof entry === 'string').slice(-MAX_KNOWN);
    const initializedChats = state.initializedChats.filter((entry): entry is string => typeof entry === 'string').map(normalize);
    const unread: Record<string, string[]> = {};
    for (const [chat, keys] of Object.entries(state.unread)) {
      if (Array.isArray(keys)) unread[normalize(chat)] = keys.filter((key): key is string => typeof key === 'string').slice(-MAX_PER_CHAT);
    }
    const newestByChat:Record<string,number>=Object.create(null);
    for(const [chat,time] of Object.entries(state.newestByChat??{}))if(typeof time==='number'&&Number.isFinite(time))newestByChat[normalize(chat)]=time;
    const handledNoticeIds=Array.isArray(state.handledNoticeIds)?state.handledNoticeIds.filter((id):id is string=>typeof id==='string').slice(-MAX_HANDLED_NOTICES):[];
    return {version: 1, initialized: state.initialized, initializedChats, known, unread,newestByChat,handledNoticeIds,manualUnread:Array.isArray(state.manualUnread)?[...new Set(state.manualUnread.filter((v):v is string=>typeof v==='string').map(normalize))]:[]};
  } catch { return emptyUnreadLedger(); }
}

export function saveUnreadLedger(account: string, ledger: UnreadLedger, storage?: Pick<Storage, 'setItem'>): void {
  const actualStorage = storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage);
  if (!actualStorage || !account.trim()) return;
  try { actualStorage.setItem(`lyra-unread-v1-${normalize(account)}`, JSON.stringify(ledger)); }
  catch { /* storage is optional; app still works in private browsing */ }
}

export function getChatUnread(ledger: UnreadLedger, chatId: string): number {
  return ledger.unread[normalize(chatId)]?.length ?? 0;
}
export function getTotalUnread(ledger: UnreadLedger): number {
  return Object.values(ledger.unread).reduce((total, keys) => total + keys.length, 0);
}

export function getTotalUnreadForChats(ledger: UnreadLedger, chatIds: readonly string[]): number {
  const uniqueChats = new Set(chatIds.map(normalize).filter(Boolean));
  let total = 0;
  for (const id of uniqueChats) total += getChatUnread(ledger, id);
  return total;
}
export function isManuallyUnread(ledger:UnreadLedger,chatId:string):boolean {
  return (ledger.manualUnread??[]).includes(normalize(chatId));
}
export function markChatUnread(ledger:UnreadLedger,chatId:string):UnreadLedger {
  const id=normalize(chatId);
  if(!id||isManuallyUnread(ledger,id))return ledger;
  return {...ledger,manualUnread:[...(ledger.manualUnread??[]),id]};
}
export function markChatRead(ledger: UnreadLedger, chatId: string): UnreadLedger {
  const id = normalize(chatId);
  if (!ledger.unread[id]?.length&&!isManuallyUnread(ledger,id)) return ledger;
  const unread = {...ledger.unread};
  delete unread[id];
  return {...ledger, unread,manualUnread:(ledger.manualUnread??[]).filter(chat=>chat!==id)};
}

export function recordIncomingMessage(ledger: UnreadLedger, message: ChatMessage, account: string,
                                      activeChatId: string | null, isVisible: boolean): UnreadLedger {
  if (!eligible(message)||normalize(message.senderId) === normalize(account)) return ledger;
  const keys = messageKeys(message);
  const known = new Set(ledger.known);
  const identity=keys.at(-1)!;
  if (known.has(identity)) return ledger;
  keys.forEach(key => known.add(key));
  const chat = normalize(message.chatId);
  const isRead = isVisible && chat === normalize(activeChatId ?? '');
  const unread = {...ledger.unread};
  if (!isRead) unread[chat] = [...(unread[chat] ?? []), identity].slice(-MAX_PER_CHAT);
  const timestamp=parseChatTime(message.createdAt);
  const newestByChat={...ledger.newestByChat};
  if(Number.isFinite(timestamp))newestByChat[chat]=Math.max(newestByChat[chat]??0,timestamp);
  return {...ledger, known: [...known].slice(-MAX_KNOWN), unread,newestByChat};
}

export function reconcileUnreadMessages(ledger: UnreadLedger, messages: readonly ChatMessage[], account: string,
                                        loadedChatIds: readonly string[], baselineReady: boolean,
                                        activeChatId: string | null, isVisible: boolean): UnreadLedger {
  if (!ledger.initialized && !baselineReady) return ledger;
  const previousChats = new Set(ledger.initializedChats);
  const allChats = new Set([...ledger.initializedChats, ...loadedChatIds.map(normalize)]);
  const known = new Set(ledger.known);
  const unread: Record<string, string[]> = {...ledger.unread};
  const newestByChat={...ledger.newestByChat};
  let changed = !ledger.initialized || allChats.size !== previousChats.size;
  for (const message of messages) {
    if(!eligible(message))continue;
    const chat = normalize(message.chatId);
    const timestamp=parseChatTime(message.createdAt);
    if(Number.isFinite(timestamp)&&timestamp>(newestByChat[chat]??0)){newestByChat[chat]=timestamp;changed=true;}
    const keys = messageKeys(message);
    const identity=keys.at(-1)!;
    const alias=message.reconciledLiveId?`${chat}|id|${message.reconciledLiveId}`:null;
    if (known.has(identity)||(alias&&known.has(alias))) {
      for (const key of keys) if (!known.has(key)) {known.add(key); changed = true;}
      continue;
    }
    for (const key of keys) known.add(key);
    changed = true;
    if ((message.historyPage??1)>1 || !Number.isFinite(timestamp) || timestamp<(ledger.newestByChat?.[chat]??0))continue;
    if (normalize(message.senderId) === normalize(account)) continue;
    if (!ledger.initialized || !previousChats.has(chat)) continue;
    if (isVisible && chat === normalize(activeChatId ?? '')) continue;
    unread[chat] = [...(unread[chat] ?? []), identity].slice(-MAX_PER_CHAT);
  }
  if (isVisible && activeChatId) {
    const chat = normalize(activeChatId);
    if (unread[chat]?.length) { delete unread[chat]; changed = true; }
  }
  if (!changed) return ledger;
  return {...ledger,version: 1, initialized: true, initializedChats: [...allChats], known: [...known].slice(-MAX_KNOWN), unread,newestByChat};
}

/** The notification center is evidence of an incoming event, even if the history
 * baseline already classified its ID as known. Reconcile once per notification,
 * without counting reactions, membership events, or a second ID for the same row.
 * Reading/deleting a notification is not the same as reading the conversation.
 */
export function reconcileUnreadNotices(ledger: UnreadLedger,
    notices: readonly {id:string; kind:string; chatId?:string; read:boolean}[],
    messages: readonly ChatMessage[], activeChatId:string|null, isVisible:boolean):UnreadLedger {
  const handled=new Set(ledger.handledNoticeIds??[]);
  const known=new Set(ledger.known);
  const unread={...ledger.unread};
  const byNotice=new Map<string,ChatMessage>();
  for(const message of messages){
    if(!eligible(message))continue;
    const chat=normalize(message.chatId);
    byNotice.set(`${chat}:${message.id}`,message);
    if(message.reconciledLiveId)byNotice.set(`${chat}:${message.reconciledLiveId}`,message);
  }
  let changed=false;
  // Oldest first so capping the ledger preserves the most recent notices.
  for(const notice of [...notices].reverse()){
    if(!notice.chatId||!['message','group','mention','group-invite'].includes(notice.kind))continue;
    const chat=normalize(notice.chatId);
    if(!chat||!notice.id.startsWith(`${notice.chatId}:`))continue;
    const rawId=notice.id.slice(notice.chatId.length+1);
    if(!rawId)continue;
    const noticeKey=`${chat}:${rawId}`;
    if(handled.has(noticeKey))continue;
    handled.add(noticeKey);changed=true;
    if(notice.read||(isVisible&&chat===normalize(activeChatId??'')))continue;
    const message=byNotice.get(noticeKey);
    const identity=`${chat}|id|${rawId}`;
    const keys=message?messageKeys(message):[identity];
    const aliases=new Set([identity,...keys, ...(message?.reconciledLiveId?[`${chat}|id|${message.reconciledLiveId}`]:[])]);
    const existing=unread[chat]??[];
    // A history row may already have counted this exact event under its server ID.
    const alreadyCounted=existing.some(id=>aliases.has(id));
    if(!alreadyCounted)unread[chat]=[...existing,keys.at(-1)!].slice(-MAX_PER_CHAT);
    for(const id of aliases)known.add(id);
  }
  return changed?{...ledger,unread,known:[...known].slice(-MAX_KNOWN),handledNoticeIds:[...handled].slice(-MAX_HANDLED_NOTICES)}:ledger;
}
