import type { ChatMessage } from '../types/chat.ts';
import { makeMediaMessage } from './mediaMessages.ts';

export const PERSONAL_STICKERS = ['🐱','🐶','🐻','🐼','🐰','🦊','🐸','🐥','🦄','💚','🎉','🌸'] as const;
export function stickerContent(sticker: string): string {
  if (!PERSONAL_STICKERS.some(value => value === sticker)) throw new Error('Sticker không hợp lệ.');
  return makeMediaMessage([{kind:'sticker',sticker}]);
}

/** Local URL card only. No third-party request, metadata scraping or remote image. */
export function extractWebLinks(text: string): {href:string;host:string;label:string}[] {
  const result: {href:string;host:string;label:string}[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    try {
      const url = new URL(match[0].replace(/[.,!?;:)}\]]+$/u,''));
      if (!['http:','https:'].includes(url.protocol) || url.username || url.password || result.some(x=>x.href===url.href)) continue;
      result.push({href:url.href,host:url.hostname,label:url.pathname==='/'?'Trang web':url.pathname});
      if(result.length===3)break;
    } catch { /* Invalid URL. */ }
  }
  return result;
}

/** Never retry unconfirmed sends, backup rows, other users or another conversation. */
export function canRetryPersonal(message: ChatMessage, user: string, chatId: string): boolean {
  return message.chatId===chatId && message.senderId.toLowerCase()===user.toLowerCase() && message.type===0 && message.id.startsWith('local:') && message.sendStatus==='failed' && Boolean(message.content.trim()) && !message.historyMatchId && !message.backupOriginalId;
}
