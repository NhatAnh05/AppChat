import type {ChatCustomization} from '../services/chatCustomization';
import type { Chat } from '../types/chat'

type ChatItemProps = { chat: Chat; selected: boolean; onSelect: (chat: Chat) => void; preference?:ChatCustomization; onCustomize?:(patch:ChatCustomization)=>void; onUnread?:()=>void; onRead?:()=>void; onDelete?:()=>void; onArchive?:()=>void }

export function ChatItem({ chat, selected, onSelect,preference,onCustomize,onUnread,onRead,onDelete,onArchive }: ChatItemProps) {
  return <div className="p4-chat-row"><button className={`chat-item ${selected ? 'is-selected' : ''}`} onClick={() => onSelect(chat)} aria-pressed={selected}>
    <span className="chat-avatar" style={{ backgroundColor: chat.avatarColor }}>{chat.avatar}{chat.online && <i className="online-dot" />}</span>
    <span className="chat-copy"><span className="chat-heading"><strong>{preference?.pinned&&<i className="bi bi-pin-angle-fill"/>} {chat.displayName??chat.name} {preference?.muted&&<i className="bi bi-bell-slash"/>}</strong><time>{chat.time}</time></span><span className="chat-preview">{chat.localAlias&&chat.localAlias!==chat.name?`Biệt danh: ${chat.localAlias} · `:""}{chat.lastMessage}</span></span>
    {chat.unreadCount ? <span className="unread-badge" aria-label={`${chat.unreadCount} tin nh\u1EAFn ch\u01B0a \u0111\u1ECDc`}>{chat.unreadCount > 99 ? "99+" : chat.unreadCount}</span> : chat.manuallyUnread ? <span className="unread-badge" aria-label="Đánh dấu chưa đọc">•</span> : null}
  </button>{onCustomize&&<details className="chat-local-menu"><summary aria-label="Tùy chọn cuộc trò chuyện"><i className="bi bi-three-dots"/></summary><div onClick={e=>e.currentTarget.parentElement?.removeAttribute('open')}>
    <button onClick={()=>onCustomize({pinned:!preference?.pinned})}>{preference?.pinned?'Bỏ ghim':'Ghim cuộc trò chuyện'}</button>
    <button onClick={chat.unreadCount||chat.manuallyUnread?onRead:onUnread}>{chat.unreadCount||chat.manuallyUnread?'Đánh dấu đã đọc':'Đánh dấu chưa đọc'}</button>
    <button onClick={()=>onCustomize({muted:!preference?.muted})}>{preference?.muted?'Bật thông báo':'Tắt thông báo'}</button>
    <button onClick={onArchive}>Lưu trữ</button><button className="chat-delete-action" onClick={onDelete}>Xóa trên thiết bị</button></div></details>}</div>
}
