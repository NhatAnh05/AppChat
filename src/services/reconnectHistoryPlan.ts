import { roomChatId } from './roomChatProtocol.ts';
import type { UserListItem } from './contactService.ts';
import type { Chat } from '../types/chat.ts';
export type HistoryTarget={username:string;chatId:string;kind:'people'|'room'};
export const activityKey=(item:UserListItem)=>`${item.type}:${item.name.trim().toLowerCase()}`;
/** On reconnect, prioritize the open conversation, then changed and cached chats.
 * On initial login fetch page one for each conversation to populate previews. */
export function reconnectHistoryPlan(items:readonly UserListItem[], previous:ReadonlyMap<string,string>|null,
  cached:readonly string[], selected:Chat|null):HistoryTarget[] {
  const result=new Map<string,HistoryTarget>();
  const add=(target:HistoryTarget)=>result.set(target.chatId.toLowerCase(),target);
  if(selected){
    const item=items.find(i=>i.type===(selected.kind==='group'?1:0)&&i.name.toLowerCase()===selected.name.toLowerCase());
    if(item)add({username:item.name,chatId:item.type===1?roomChatId(item.name):item.name,kind:item.type===1?'room':'people'});
    else if(selected.kind!=='group')add({username:selected.name,chatId:selected.id,kind:'people'});
  }
  for(const item of items) {
    const rawId=item.type===1?roomChatId(item.name):item.name;
    const id=rawId;
    if(result.has(id.toLowerCase()))continue;
    if(!previous || cached.some(key=>key.toLowerCase()===id.toLowerCase()) || previous.get(activityKey(item))!==item.actionTime) {
      add({username:item.name,chatId:id,kind:item.type===1?'room':'people'});
    }
  }
  return [...result.values()];
}
