import {messageDisplayId} from '../services/messageDisplayOrder.ts';
import { linkHost } from "../services/messageEnhancements.ts";
import AlbumDownload from './AlbumDownload';
import { Link } from "react-router-dom";
import { makeRoomInvitePath, parseRoomInviteMessage } from "../services/groupInvitation.ts";
import MediaViewer from "./MediaViewer";
import type { LyraMedia } from "../services/mediaMessage";
import MediaAttachment from "./MediaAttachment";
import { albumRows } from "../services/albumLayout";
import { formatChatTime } from "../utils/chatTime";
import { parseMediaCollection } from "../services/mediaMessage";
import { parseInteraction } from "../services/messageInteractions";
import { useState } from "react";
import { sendStatusLabel } from "../services/p4MessageTools.ts";
import type { ChatMessage } from "../types/chat";

type MessageItemProps = {
  message: ChatMessage;
  currentUserId: string;
  reactions?: string[];
  currentReactions?: string[];
  onReaction?: (emoji: string) => void;
  onReply?: () => void;
  onJumpReply?: (id: string) => void;
  bookmarked?: boolean;
  onBookmark?: () => void;
  onForward?: () => void;
  selecting?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  highlighted?: boolean;
  pinned?: boolean;
  onPin?: ()=>void;
  onHide?: ()=>void;
  onEdit?:()=>void; onRecall?:()=>void; onRetry?:()=>void; receipt?:string; edited?:boolean; recalled?:boolean;
};

const REACTIONS = ["❤️", "😂", "😮", "😢", "😡", "👍"];
export default function MessageItem({ message, currentUserId, reactions = [], currentReactions = [], onReaction, onReply, onJumpReply, bookmarked = false, onBookmark, onForward, selecting = false, selected = false, onSelect, highlighted = false, pinned=false, onPin, onHide, onEdit, onRecall, onRetry, receipt, edited, recalled }: MessageItemProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [viewerIndex,setViewerIndex]=useState<number|null>(null);
  const interaction = parseInteraction(message.content);
  const reply = interaction?.kind === "reply" ? interaction.reply : null;
  const displayContent = (interaction?.kind === "reply" || interaction?.kind === "expiring") ? interaction.text : message.content;
  const media = parseMediaCollection(displayContent);
  const invite = parseRoomInviteMessage(displayContent);
  const viewerItems:LyraMedia[]=(media?.items??[]).flatMap(item=> (item.kind==='image'||item.kind==='gif')&&item.url ? [{kind:item.kind,url:item.url,name:item.name||'Hình ảnh',size:item.size}] : []);
  const isSent = message.senderId.toLocaleLowerCase() === currentUserId.toLocaleLowerCase();
  const senderName = message.senderName ?? message.senderId;
  const senderInitials = senderName.trim().slice(0, 2).toUpperCase();
  const stableId = !/^(local|ack|live|unverified):/.test(message.id);
  const status=receipt??sendStatusLabel(message);
  const preview= !media&&!recalled ? displayContent.match(/https?:\/\/[^\s<>]+/i)?.[0]:undefined;
  const recipient = message.recipientName ? ` đến ${message.recipientName}` : "";

  return (
    <div id={`lyra-message-${message.id}`} data-display-id={messageDisplayId(message)} className={`message-row ${isSent ? "sent" : "received"} ${selecting ? "is-selecting" : ""} ${selected ? "lyra-selected-message" : ""} ${highlighted ? "lyra-search-hit" : ""}`}>
      {viewerIndex!==null && viewerItems[viewerIndex] && <MediaViewer items={viewerItems} initialIndex={viewerIndex} onClose={()=>setViewerIndex(null)}/>}
      {selecting && <input type="checkbox" className="lyra-workspace-checkbox" aria-label={`Chọn tin nhắn của ${senderName}`} checked={selected} onChange={onSelect} />}
      <div className="message-content-wrap">
        <div className="message-meta" title={`Từ ${senderName}${recipient}`}>
          <strong className="message-sender-name">{senderName}</strong>
          <span aria-hidden="true">·</span>
          <time className="message-time">{formatChatTime(message.createdAt, true)}</time>
        </div>
        <div className="message-body">
          {!isSent && <span className="message-sender-avatar" aria-hidden="true">{senderInitials}</span>}
          <div className="lyra-message-core">
          {reply && <button type="button" className="lyra-replied-preview" title="Đi đến tin nhắn gốc" onClick={() => onJumpReply?.(reply.id)}>
            <strong>↪ {reply.sender}</strong><span>{reply.excerpt}</span>
          </button>}
          {pinned&&<small className="message-time"><i className="bi bi-pin-angle-fill"/> Đã ghim</small>}
          <div className="lyra-bubble-anchor">
          <div className={`message-bubble${media ? " has-media" : ""}${media && media.items.length > 1 ? " has-album" : ""}${media && media.items.length === 1 && ['image','gif','video'].includes(media.items[0].kind) ? " has-visual-media" : ""}`}>
            {media ? <div className={media.items.length > 1 ? "lyra-media-album" : "lyra-media-single"}>
              {albumRows(media.items.map(item=>item.kind)).map((row)=> <div key={row[0]} className={media.items.length>1 ? `lyra-album-row lyra-album-row-${row.length}` : undefined}>
                {row.map(index=>{const item=media.items[index];const thumbnail=media.items.length>1 && ['image','gif'].includes(item.kind);return <div key={index} className={thumbnail?'lyra-album-tile':undefined}>
                  {item.kind==='sticker'?<span className="lyra-sticker">{/^lyra-(cat|bear|rabbit|happy|love|party)$/.test(item.sticker??"")?<img width="112" height="112" src={`${import.meta.env.BASE_URL}stickers/${item.sticker}.svg`} alt="Sticker"/>:item.sticker}</span>:item.url?<MediaAttachment key={item.url} thumbnail={thumbnail} onOpen={()=>setViewerIndex(media.items.slice(0,index).filter(v=>(v.kind==='image'||v.kind==='gif')&&v.url).length)} media={{kind:item.kind,url:item.url,name:item.name||'Tệp đính kèm',size:item.size}}/>:null}
                </div>})}
              </div>)}
              {media.items.length>1&&<AlbumDownload items={media.items.flatMap(item=>item.kind!=='sticker'&&item.url?[{kind:item.kind,url:item.url,name:item.name||'Tệp đính kèm',size:item.size}]:[])}/>}
              {media.caption && <p className="message-content">{media.caption}</p>}
            </div> : invite ? <div className="lyra-room-invite-message"><strong>Lời mời tham gia nhóm</strong><span>{invite.name}</span><Link to={makeRoomInvitePath(invite.name)}>Xem lời mời / Tham gia</Link><small>Mã mời: {invite.code}</small></div> : <p className="message-content">{displayContent}</p>}
          {isSent && status && <small role="status" className="message-time lyra-message-status" title={receipt?"Xác nhận từ client LyraChat bên nhận":"Trạng thái gửi tới máy chủ"}><i className={`bi ${status.startsWith("Có trong lịch sử")?"bi-database":status.includes("thất bại")?"bi-exclamation-circle":status.includes("gửi…")?"bi-clock":"bi-check2"}`} aria-hidden="true"/> {status}</small>}
          </div>
          {interaction?.kind==="expiring"&&<small className="message-time">Tự ẩn sau {interaction.seconds} giây</small>}
          {edited&&!recalled&&<small className="message-time">Đã chỉnh sửa</small>}
          {preview&&<a className="lyra-link-card" href={preview} target="_blank" rel="noopener noreferrer"><strong><i className="bi bi-link-45deg"/> {linkHost(preview)}</strong><small>{preview}</small></a>}
          <div className={`lyra-message-actions${pickerOpen || moreOpen ? " is-open" : ""}`} role="group" aria-label="Thao tác tin nhắn" onKeyDown={e=>{if(e.key==='Escape'){setMoreOpen(false);setPickerOpen(false);}}}>
            <div className="lyra-react-anchor">
              <button type="button" disabled={!stableId} onClick={() => { setMoreOpen(false); setPickerOpen(v => !v); }} title="Thả cảm xúc" aria-label="Thả cảm xúc"><i className="bi bi-emoji-smile" /></button>
              {pickerOpen && <div className="lyra-react-picker" role="group" aria-label="Chọn cảm xúc">
                {REACTIONS.map(emoji => <button key={emoji} type="button" className={currentReactions.includes(emoji) ? "is-active" : ""} title={currentReactions.includes(emoji) ? "Gỡ cảm xúc" : `Thêm ${emoji}`}
                  onClick={() => { onReaction?.(emoji); setPickerOpen(false); }}>{emoji}</button>)}
              </div>}
            </div>
            <button type="button" disabled={!stableId} onClick={onReply} title="Trả lời tin nhắn" aria-label="Trả lời tin nhắn"><i className="bi bi-reply" /></button>
            <button type="button" disabled={message.id.startsWith('unverified:backup:')||message.sendStatus==='pending'||message.sendStatus==='unconfirmed'||message.sendStatus==='failed'} onClick={onForward} title="Chuyển tiếp tin nhắn" aria-label="Chuyển tiếp tin nhắn"><i className="bi bi-forward" /></button>
            {onPin&&<button type="button" title={pinned?"Bỏ ghim ở phía bạn":"Ghim ở phía bạn"} aria-label={pinned?"Bỏ ghim ở phía bạn":"Ghim ở phía bạn"} onClick={onPin}><i className={`bi bi-pin-angle${pinned?"-fill":""}`}/></button>}
            <button type="button" onClick={onBookmark} title={bookmarked ? "Bỏ lưu tin nhắn" : "Lưu tin nhắn"} aria-label={bookmarked ? "Bỏ lưu tin nhắn" : "Lưu tin nhắn"}><i className={`bi bi-${bookmarked ? "bookmark-fill" : "bookmark"}`} /></button>
            {onHide&&<button type="button" title="Ẩn ở phía bạn" aria-label="Ẩn ở phía bạn" onClick={onHide}><i className="bi bi-trash"/></button>}
            <div className="lyra-more-anchor">
              <button type="button" title="Thao tác khác" aria-label="Thao tác khác" aria-expanded={moreOpen} onClick={()=>{setPickerOpen(false);setMoreOpen(v=>!v);}}><i className="bi bi-three-dots"/></button>
              {moreOpen && <div className="lyra-message-more" onClick={()=>setMoreOpen(false)}>
                {onEdit&&<button type="button" onClick={onEdit}><i className="bi bi-pencil"/> Chỉnh sửa</button>}
                {onRecall&&<button type="button" onClick={onRecall}><i className="bi bi-arrow-counterclockwise"/> Thu hồi</button>}
                {onRetry&&<button type="button" onClick={onRetry}><i className="bi bi-arrow-repeat"/> Gửi lại</button>}
                <button type="button" onClick={()=>{void navigator.clipboard.writeText(displayContent).catch(()=>window.alert('Không thể sao chép tin nhắn.'));}}><i className="bi bi-copy"/> Sao chép</button>
              </div>}
            </div>
          </div>
          </div>
          {message.id.startsWith("unverified:backup:") && <small className="message-time">Bản sao cục bộ · chưa xác minh</small>}

          {reactions.length > 0 && <div className="lyra-message-reactions">{Array.from(new Set(reactions)).map(emoji => <button key={emoji} type="button" className={currentReactions.includes(emoji) ? "mine" : ""}
            title="Bấm để thả hoặc gỡ cảm xúc" onClick={() => onReaction?.(emoji)}>{emoji}<small>{reactions.filter(e => e === emoji).length}</small></button>)}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
