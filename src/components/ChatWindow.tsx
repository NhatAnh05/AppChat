import { roomAccessDenied, roomAccessUnverified } from '../services/roomAccessState.ts';
import { verifiedGroupRole, verifiedGroupNames } from '../services/groupMembershipEvents.ts';
import { clientId } from "../utils/clientId.ts";
import {parseChatTime} from '../utils/chatTime';
import {afterClear} from '../services/chatCustomization';
import {themes,quickEmojis,type ChatCustomization,type ChatTheme} from '../services/chatCustomization';
import type {CSSProperties} from 'react';
import {requestCall,requestGroupCall} from '../services/callEvents';
import { currentSessionSignal, isCurrentSession } from '../services/sessionScope.ts';
import { useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector, useStore } from 'react-redux'
import { addMessage, replaceMessage, setMessageStatus, fetchPeopleChatHistory, fetchRoomChatHistory } from '../features/messages/messagesSlice'
import type { AppDispatch, RootState } from '../store/store'
import { isHidden } from '../services/p4MessageTools.ts';
import {useResolvedMedia} from '../services/useResolvedMedia.ts';
function DetailMediaThumb({url,name}:{url:string;name:string}){const resolved=useResolvedMedia(url);return resolved.url?<img alt={name} src={resolved.url} referrerPolicy="no-referrer"/>:<i className="bi bi-image" aria-label={name}/>;}
import { parseInteraction } from '../services/messageInteractions';
import type { MessagePreferences } from "../services/p4MessageTools.ts";
import MessageList from './MessageList'
import GroupRoleOverview from './GroupRoleOverview'
import MessageInput from './MessageInput'
import type { Chat } from '../types/chat'
import type { ReplyReference } from '../services/messageInteractions'
import { eligibleInviteFriends, makeRoomInviteCode, makeRoomInviteLink, makeRoomInviteMessage } from '../services/groupInvitation.ts';
import { peopleChatService, UnconfirmedSendError } from '../services/peopleChatService.ts';
import { readableGroupError } from '../services/groupManagement.ts'
import { isHistoryUnsupported } from '../services/chatHistoryTransport.ts'
import { collectLoadedMedia, humanText, isUserMessage, normalizeSearch } from '../services/messageWorkspace.ts'
import { historyDisplayMessages, hasLinkedServerHistory } from '../services/chatHistoryReconciliation.ts';
import { displayRoomRoster, observedRoomSenders } from '../services/roomRoster.ts';
import { HISTORY_REFRESH_MS } from '../services/chatRefreshPolicy.ts'

type ChatWindowProps = {
    customization?:ChatCustomization
    onCustomize?:(patch:ChatCustomization)=>void
    onDelete?:()=>void
    onUnread?:()=>void
    favoriteMode?: boolean
    isFavorite?: boolean
    onToggleFavorite?: () => void
    chat: Chat | null
    currentUserId: string
    messagePreferences: MessagePreferences
    onMessagePreferences: (next:MessagePreferences)=>void
    onMessageSent?: () => void
    onLeaveRoom?: (name:string) => Promise<void>
    canDisband?:boolean
    onDisbandRoom?:(name:string)=>Promise<void>
    onRenameGroup?: (room:string,name:string)=>void
    onCheckPresence?: (username: string) => Promise<boolean | undefined>
    historySyncWarning?: string
    onDismissHistorySyncWarning?:()=>void
    presenceError?: string | null
    presenceChecking?: boolean
    unreadCount?: number
    onOpenNotifications?: () => void
    onOpenApiLog?: () => void
    onCompose?: () => void
    onBack?: () => void
    onOpenSettings?: () => void
}

export default function ChatWindow({customization,onCustomize,onDelete,onUnread,favoriteMode=false,isFavorite=false,onToggleFavorite,chat, currentUserId, messagePreferences, onMessagePreferences, onMessageSent, onLeaveRoom, canDisband=false,onDisbandRoom,onRenameGroup, onCheckPresence, presenceChecking, presenceError, historySyncWarning, onDismissHistorySyncWarning, unreadCount = 0, onOpenNotifications, onOpenApiLog, onCompose, onOpenSettings, onBack}: ChatWindowProps) {
    const [nicknameDraft,setNicknameDraft]=useState(customization?.nickname??'');
    const customizationPanel=<div className="chat-custom-panel"><label>Biệt danh<input maxLength={60} value={nicknameDraft} placeholder="Tên hiển thị" onChange={e=>setNicknameDraft(e.target.value)}/></label><button onClick={()=>onCustomize?.({nickname:nicknameDraft.trim()})}>Lưu biệt danh</button><label>Chủ đề<select value={customization?.theme??'default'} onChange={e=>onCustomize?.({theme:e.target.value as ChatTheme})}>{Object.entries({default:'Mặc định',blue:'Xanh dương',rose:'Hồng',violet:'Tím',amber:'Vàng'}).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Emoji mặc định<select value={customization?.emoji??'👍'} onChange={e=>onCustomize?.({emoji:e.target.value})}>{quickEmojis.map(e=><option key={e}>{e}</option>)}</select></label></div>;
    const dispatch = useDispatch<AppDispatch>()
    const store = useStore<RootState>()
    const friends = useSelector((state:RootState)=>state.contacts.friends);
    const [inviteQuery,setInviteQuery]=useState('');
    const [inviteSelected,setInviteSelected]=useState<string[]>([]);
    const [inviteResults,setInviteResults]=useState<Record<string,string>>({});
    const [inviteIds,setInviteIds]=useState<Record<string,string>>({});
    const [inviteBusy,setInviteBusy]=useState(false);
    const inviteLock=useRef(false);
    const [session] = useState(currentSessionSignal)
    const [favoriteView,setFavoriteView]=useState<'all'|'media'>('all');
    const [detailOpen, setDetailOpen] = useState(false)
    const [detailView,setDetailView]=useState<{view:'all'|'media'; sequence:number}>({view:'all',sequence:0});
    const openDetailView=(view:'all'|'media')=>{setDetailView(old=>({view,sequence:old.sequence+1}));setDetailOpen(false);};
    const [groupTab,setGroupTab]=useState<'members'|'invite'|'settings'>('members')
    const [toolsOpen, setToolsOpen] = useState(false)
    const [memberQuery, setMemberQuery] = useState('')
    const [renameDraft,setRenameDraft]=useState<string|null>(null);
    const [renameFeedback,setRenameFeedback]=useState('');
    const [groupFeedback, setGroupFeedback] = useState('')
    const [mentionRequest, setMentionRequest] = useState<{id:number;text:string}|null>(null)
    const [roomError, setRoomError] = useState('')
    const [leaveBusy, setLeaveBusy] = useState(false)
    const [leaveConfirm, setLeaveConfirm] = useState(false)
    const [replyTo, setReplyTo] = useState<ReplyReference | null>(null)


    const chatId = chat?.id;
    const chatKind = chat?.kind;
    const chatName = chat?.name;
    const history=useSelector((state:RootState)=>chatId?state.messages.historyByChat[chatId]:undefined);
    const members=history?.roomMembers??[];
    const membersLoading=Boolean(history?.loading);
    const membersKnown=history?.roomMembers!==undefined;
    const membersError=history?.roomMembersError;
    const roomOwner=history?.roomOwner;
    const reportedOwner=history?.roomReportedOwner;
    const ownership=chatName&&(roomAccessDenied(chatName)||roomAccessUnverified(chatName))?'unknown':verifiedGroupRole(history,currentUserId);
    const allMessages=useSelector((state:RootState)=>state.messages.messages);
    const knownGroup=useSelector((state:RootState)=>state.contacts.groups.some(g=>g.id.trim().toLowerCase()===chatName?.trim().toLowerCase()));
    const displayMembers=chatKind==='group'?displayRoomRoster(members,currentUserId,false,roomOwner??reportedOwner):[];
    const completeRoster=membersKnown && !membersLoading && !membersError && history?.roomServerConfirmed===true && !history.error;
    const selfVerified=!!chatName&&!roomAccessDenied(chatName)&&!roomAccessUnverified(chatName)&&verifiedGroupNames(history).some(name=>name.toLowerCase()===currentUserId.trim().toLowerCase());
    const rosterLabel=completeRoster?`${displayMembers.length} thành viên`:displayMembers.length?`${displayMembers.length} thành viên đã biết${membersError||membersLoading?' · chưa cập nhật':''}`:membersKnown?'Chưa xác định số thành viên':'Nhóm trò chuyện';
    const observed=chatId&&chatKind==='group'?observedRoomSenders(allMessages,chatId,currentUserId,members).filter(name=>!displayMembers.some(member=>member.name.toLowerCase()===name.toLowerCase())):[];

    useEffect(() => {
        if (!chatId || chatName === undefined || !isCurrentSession(session) || isHistoryUnsupported(chatKind === 'group' ? 'room' : 'people',chatName)) return
        void dispatch(chatKind === 'group' ? fetchRoomChatHistory({username:chatName,chatId:chatId,page:1,force:true}) : fetchPeopleChatHistory({username: chatName, chatId: chatId, page: 1,force:true}))
    }, [chatId, chatKind, chatName, dispatch, session])

    // Nhận tin mới qua SEND_CHAT. Đồng bộ dự phòng chỉ một lần/phút, KHÔNG gọi
    // thêm mỗi lần cửa sổ focus (Edge thường phát sinh rất nhiều focus events).
    useEffect(() => {
        if (!chatId || chatName === undefined || !isCurrentSession(session)) return;
        const refresh = () => {
            if (!isCurrentSession(session) || isHistoryUnsupported(chatKind === 'group' ? 'room' : 'people',chatName) ||
                document.visibilityState !== 'visible' || !navigator.onLine || !document.hasFocus()) return;
            void dispatch(chatKind === 'group'
                ? fetchRoomChatHistory({username: chatName, chatId: chatId, page: 1, force: true})
                : fetchPeopleChatHistory({username: chatName, chatId: chatId, page: 1, force: true}));
        };
        const interval = window.setInterval(refresh, HISTORY_REFRESH_MS);
        return () => window.clearInterval(interval);
    }, [chatId, chatKind, chatName, dispatch, session]);

    useEffect(()=>{
        if(!detailOpen)return;
        const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setDetailOpen(false);};
        document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close);
    },[detailOpen]);

    const openDetails = async () => {
        if (!isCurrentSession(session)) return;
        setDetailOpen(true);
        setRoomError('');
        setMemberQuery('');
        setGroupFeedback('');
        setLeaveConfirm(false);
        if (chat?.kind === 'group' && !history?.loading && !isHistoryUnsupported('room',chat.name)) {
            await dispatch(fetchRoomChatHistory({username:chat.name,chatId:chat.id,page:1,force:true}));
        }
    };
    const copyInvite = async (kind:'code'|'link') => {
        if (!chat || chat.kind !== 'group') return;
        const value=kind==='code'?makeRoomInviteCode(chat.name):makeRoomInviteLink(chat.name,window.location.origin);
        try {
            await navigator.clipboard.writeText(value);
            setGroupFeedback(kind==='code'?'Đã sao chép mã mời.':'Đã sao chép liên kết mời.');
        } catch { setGroupFeedback('Không sao chép được. Hãy chọn và sao chép nội dung trong ô bên dưới.'); }
    };
    const inviteFriends=eligibleInviteFriends(friends,currentUserId,displayMembers);
    const sendInvitations=async()=>{
        if(!chat || chat.kind!=='group'||inviteLock.current||!isCurrentSession(session))return;
        const roomName=chat.name;
        const recipients=inviteFriends.filter(friend=>inviteSelected.includes(friend.id)&&!Object.hasOwn(inviteResults,friend.id));
        if(!recipients.length)return;
        inviteLock.current=true;setInviteBusy(true);
        try {
            for(const friend of recipients){
                if(!isCurrentSession(session)||!store.getState().contacts.groups.some(g=>g.id.trim().toLowerCase()===roomName.trim().toLowerCase()))break;
                if(!store.getState().contacts.friends.some(f=>f.id===friend.id))continue;
                const content=makeRoomInviteMessage(roomName),sentAt=new Date().toISOString(),id=`local:${clientId()}`;
                const known=store.getState().messages.messages.filter(m=>m.chatId===friend.id).map(m=>m.id);
                dispatch(addMessage({id,chatId:friend.id,senderId:currentUserId,senderName:currentUserId,recipientId:friend.id,content,createdAt:sentAt,orderAt:sentAt,type:0,sendStatus:'pending',knownServerIds:known.filter(v=>! /^(local|live|ack|unverified):/.test(v))}));
                setInviteIds(previous=>({...previous,[friend.id]:id}));
                let result='';
                try {
                    const message=await peopleChatService.sendMessage(currentUserId,friend.id,content,known);
                    if(!isCurrentSession(session))break;
                    if(!message)throw new UnconfirmedSendError('Máy chủ chưa xác nhận lời mời.');
                    dispatch(replaceMessage({id,message:{...message,chatId:friend.id,orderAt:sentAt,sendStatus:'confirmed'}}));
                    result='Máy chủ đã xác nhận tin mời';
                } catch(error){
                    if(!isCurrentSession(session))break;
                    const uncertain=error instanceof UnconfirmedSendError;
                    dispatch(setMessageStatus({chatId:friend.id,id,status:uncertain?'unconfirmed':'failed'}));
                    result=uncertain?'Chưa có ACK — kiểm tra hội thoại':'Gửi thất bại — kiểm tra hội thoại';
                    if(uncertain)void dispatch(fetchPeopleChatHistory({username:friend.id,chatId:friend.id,page:1,force:true}));
                }
                setInviteResults(previous=>({...previous,[friend.id]:result}));
            }
            if(isCurrentSession(session)){setInviteSelected([]);onMessageSent?.();}
        } finally{inviteLock.current=false;setInviteBusy(false);}
    };
    const filteredMembers = displayMembers.filter(member => normalizeSearch(member.name).includes(normalizeSearch(memberQuery)));
    const handleLeave = async () => {
        if (!isCurrentSession(session) || !chat || chat.kind !== 'group' || leaveBusy || !leaveConfirm || ownership!=='non_owner' || !onLeaveRoom) return;
        setLeaveBusy(true);
        setRoomError('');
        try {
            await onLeaveRoom(chat.name);
            setDetailOpen(false);
            setLeaveConfirm(false);
        } catch (error) {
            setRoomError(readableGroupError(error));
        } finally {
            setLeaveBusy(false);
        }
    };

    const handleDisband=async()=>{
        if(!chat||chat.kind!=='group'||ownership!=='owner'||!canDisband||!onDisbandRoom||leaveBusy||!isCurrentSession(session))return;
        if(!window.confirm(`Giải tán nhóm “${chat.name}” trong LyraChat? Thành viên dùng bản mới sẽ đồng bộ trạng thái; API cũ không xóa phòng khỏi máy chủ. Hành động này không thể hoàn tác.`))return;
        setLeaveBusy(true);setRoomError('');
        try{await onDisbandRoom(chat.name);setDetailOpen(false);}catch(error){setRoomError(readableGroupError(error));}finally{setLeaveBusy(false);}
    };
    if (!chat) {
        return (<main className="chat-window chat-window-empty">
                <div className="empty-chat-topbar">
                    <button type="button" className="topbar-icon-button" aria-label={`Thông báo${unreadCount ? `: ${unreadCount} tin chưa đọc` : ""}`} onClick={onOpenNotifications}><i className="bi bi-bell" />{unreadCount > 0 && <span className="topbar-dot" />}</button>
                    <button type="button" className="topbar-avatar-button" aria-label="Cài đặt tài khoản" onClick={onOpenSettings}>{currentUserId.slice(0,2).toUpperCase()}</button>
                </div>
                <div className="empty-chat hero-empty">
                    <div className="lyra-empty-art" aria-hidden="true"><div className="lyra-speech primary"><i/><i/><i/></div><div className="lyra-speech secondary"><i/><i/><i/></div><span className="lyra-art-sparkle">✦</span><span className="lyra-paper-plane"><i className="bi bi-send-fill" /></span></div>
                    <h2>Tin nhắn của bạn</h2>
                    <p>Chọn một cuộc trò chuyện, hoặc tạo mới để bắt đầu nhắn tin và gọi điện trên LyraChat.</p>
                    <button type="button" className="empty-chat-primary" onClick={onCompose}><i className="bi bi-pencil-square" /> Tạo cuộc trò chuyện mới</button>
                </div>
            </main>
        )
    }

    const detailRows=historyDisplayMessages(allMessages.filter(m=>m.chatId===chat.id&&afterClear(parseChatTime(m.createdAt),customization?.clearedAt)));
    const recalledIds=new Set(detailRows.flatMap(m=>{const e=parseInteraction(m.content);return e?.kind==='control'&&e.action==='recall'?[e.targetId]:[];}));
    const detailMessages=detailRows.filter(m=>isUserMessage(m)&&!isHidden(m,messagePreferences)&&!recalledIds.has(m.id)&&!recalledIds.has(m.reconciledLiveId??''));
    const detailMedia=collectLoadedMedia(detailMessages);
    const detailLinks=[...new Set(detailMessages.filter(m=>!collectLoadedMedia([m]).length).flatMap(m=>humanText(m).match(/https?:\/\/[^\s<>"']+/g)??[]))];
    return (<main className={`chat-window${favoriteMode?" favorite-chat-window":""}`} data-custom-theme={customization?.theme??"default"} style={{"--chat-custom-color":themes[customization?.theme??"default"]||undefined} as CSSProperties}>
            <header className="chat-window-header">
                {onBack && <button type="button" className="chat-circle-btn lyra-mobile-back" aria-label="Quay lại danh sách" onClick={onBack}><i className="bi bi-chevron-left" /></button>}
                <div className="chat-avatar" style={{ backgroundColor: chat.avatarColor }}>
                    {chat.avatar}
                    {chat.kind !== 'group' && chat.online === true && <i className="online-dot" />}
                </div>

                <div className="chat-header-info">
                    <h2>{chat.name} {favoriteMode && <i className="bi bi-star-fill favorite-gold"/>}</h2>
                    <span className={chat.kind!=='group' && chat.online===true ? "lyra-presence-online" : undefined}>{chat.kind === 'group' ? rosterLabel : chat.online === true ? 'Đang hoạt động' : chat.online === false ? 'Máy chủ báo ngoại tuyến' : 'Chưa rõ trạng thái'}</span>
                    {chat.localAlias&&chat.localAlias!==chat.name&&<small>Biệt danh trên thiết bị: {chat.localAlias}</small>}
                    {chat.kind==='group'&&!selfVerified&&<small role="status">Chưa đủ dữ liệu để xác minh thành viên</small>}
                    {chat.kind === 'people' && chat.recentIncomingAt !== undefined && chat.online !== true && <small title="Đã nhận tin realtime gần đây; không thay thế kết quả API online">Vừa nhận tin · trạng thái có thể khác thực tế</small>}
                    {chat.kind === 'people' && presenceError && <small role="status" title={presenceError} style={{color:'#b45309',fontSize:'11px'}}>Không kiểm tra được: {presenceError}</small>}
                </div>
                <div className="chat-header-actions">
                    {<><button type="button" className="chat-circle-btn" title="Gọi thoại" aria-label="Gọi thoại" disabled={chat.kind==='group'&&!selfVerified} onClick={() => chat.kind==='group'?requestGroupCall(chat.name,"voice",displayMembers.map(m=>m.name)):requestCall(chat.id,"voice")}><i className="bi bi-telephone" /></button>
                    <button type="button" className="chat-circle-btn" title="Gọi video" aria-label="Gọi video" disabled={chat.kind==='group'&&!selfVerified} onClick={() => chat.kind==='group'?requestGroupCall(chat.name,"video",displayMembers.map(m=>m.name)):requestCall(chat.id,"video")}><i className="bi bi-camera-video" /></button>
                    </>}
                    <button type="button" className="chat-tools-trigger" title="Tìm kiếm và công cụ tin nhắn" aria-label="Tìm kiếm và công cụ tin nhắn" aria-expanded={toolsOpen} onClick={() => setToolsOpen(old => !old)}><i className="bi bi-search" /></button>
                    <button type="button" className="chat-circle-btn" title="Thông tin" aria-label="Thông tin" onClick={() => { void openDetails(); }}><i className="bi bi-info-circle" /></button>
                    <details className="lyra-header-more" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}>
                      <summary className="chat-circle-btn" aria-label="Thêm tùy chọn" title="Thêm tùy chọn"><i className="bi bi-three-dots" /></summary>
                      <div className="lyra-header-menu" onClick={e=>{if((e.target as HTMLElement).closest('button:not(:disabled)')) e.currentTarget.parentElement?.removeAttribute('open');}}>
                    <button onClick={()=>onCustomize?.({pinned:!customization?.pinned})}>{customization?.pinned?"Bỏ ghim":"Ghim cuộc trò chuyện"}</button><button onClick={onUnread}>Đánh dấu chưa đọc</button><button onClick={()=>onCustomize?.({muted:!customization?.muted})}>{customization?.muted?"Bật thông báo":"Tắt thông báo"}</button><button onClick={onDelete}>Xóa trên thiết bị</button>
                    {chat.kind==='group'&&selfVerified&&ownership==='owner'&&<button type="button" className="chat-circle-btn" title={canDisband?'Mở xác nhận giải tán nhóm':'Máy chủ chưa cung cấp API giải tán nhóm'} onClick={()=>{setGroupTab('settings');void openDetails();}}><i className="bi bi-trash3"/> Giải tán nhóm{!canDisband?' (chưa hỗ trợ API)':''}</button>}
                    {chat.kind==='group'&&selfVerified&&ownership==='non_owner'&&<button type="button" className="chat-circle-btn" onClick={()=>{setGroupTab('settings');void openDetails();setLeaveConfirm(true);}}><i className="bi bi-box-arrow-right"/> Rời nhóm</button>}
                    {onToggleFavorite && <button type="button" className="chat-circle-btn" onClick={onToggleFavorite}><i className={`bi bi-star${isFavorite?"-fill":""}`}/> {isFavorite?"Bỏ yêu thích":"Thêm vào yêu thích"}</button>}
                    {onOpenApiLog && <button type="button" className="chat-circle-btn" title="Nhật ký API" aria-label="Nhật ký API" onClick={onOpenApiLog}><i className="bi bi-file-earmark-text" /> Nhật ký API</button>}
                    {chat.kind === 'people' && onCheckPresence && <button type="button" className="chat-circle-btn" title="Cập nhật trạng thái hoạt động" aria-label="Cập nhật trạng thái hoạt động" disabled={presenceChecking} onClick={() => void onCheckPresence(chat.id)}><i className="bi bi-arrow-clockwise" /> Cập nhật trạng thái</button>}
                    <button type="button" className="chat-circle-btn lyra-bell-button" title="Thông báo" aria-label={`Thông báo${unreadCount ? `: ${unreadCount} tin chưa đọc` : ""}`} onClick={onOpenNotifications}><i className="bi bi-bell" />{unreadCount > 0 && <span className="lyra-bell-dot"/>} Thông báo</button>
                      </div>
                    </details>
                </div>
            </header>

            {detailOpen && <div className="lyra-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setDetailOpen(false) }}>
                <section className={`lyra-detail-card${chat.kind==='group'?' lyra-group-detail-card':' conversation-info-card'}`} role="dialog" aria-modal="true" aria-label={chat.kind === "group" ? "Thông tin nhóm" : "Thông tin trang cá nhân"}>
                    {chat.kind==='group'?<div className="lyra-group-dialog-header"><span className="lyra-group-member-avatar">{chat.avatar}</span><div><h2>{chat.displayName??chat.name}</h2><small>{rosterLabel}</small></div><button className="lyra-icon-close" onClick={()=>setDetailOpen(false)} aria-label="Đóng thông tin nhóm"><i className="bi bi-x-lg" /></button></div>:<>
                    <div className="conversation-info-banner"><h3><i className="bi bi-info-circle"/> Thông tin cuộc trò chuyện</h3><button type="button" className="lyra-icon-close" onClick={()=>setDetailOpen(false)} aria-label="Đóng"><i className="bi bi-x-lg"/></button></div>
                    <div className="conversation-info-profile"><div className="lyra-detail-avatar" style={{background:chat.avatarColor}}>{chat.avatar}{chat.online===true&&<span className="conversation-online-dot"/>}</div><h2>{chat.displayName??chat.name}</h2><span className="lyra-detail-status">{chat.online===true?'Đang hoạt động':chat.online===false?'Máy chủ báo ngoại tuyến':'Chưa rõ trạng thái'}</span></div>
                    <div className="conversation-info-actions">
                      <button onClick={()=>{setDetailOpen(false);requestCall(chat.id,'voice');}}><i className="bi bi-telephone"/>Gọi thoại</button>
                      <button onClick={()=>{setDetailOpen(false);requestCall(chat.id,'video');}}><i className="bi bi-camera-video"/>Gọi video</button>
                      <button onClick={()=>onCustomize?.({pinned:!customization?.pinned})}><i className="bi bi-pin-angle"/>{customization?.pinned?"Bỏ ghim":"Ghim"}</button>
                      <button onClick={()=>onCustomize?.({muted:!customization?.muted})}><i className="bi bi-bell"/>{customization?.muted?"Bật thông báo":"Tắt thông báo"}</button>
                      <button onClick={()=>{setDetailOpen(false);setToolsOpen(true);}}><i className="bi bi-three-dots"/>Khác</button>
                    </div>
                    <div className="conversation-info-sections">
                    <section className="conversation-info-media"><button className="conversation-info-row" onClick={()=>openDetailView('media')}><i className="bi bi-images"/><strong>Ảnh, video, tệp</strong><span>{detailMedia.length} mục</span><i className="bi bi-chevron-right"/></button><div className="conversation-info-thumbs">{detailMedia.filter(m=>m.kind==='image'||m.kind==='gif').slice(-3).map(m=><button key={`${m.messageId}-${m.index}`} onClick={()=>openDetailView('media')}><DetailMediaThumb url={m.url} name={m.name}/></button>)}<button onClick={()=>openDetailView('media')}>+ Xem tất cả</button></div></section>
                    <details><summary className="conversation-info-row"><i className="bi bi-link-45deg"/><strong>Liên kết đã chia sẻ</strong><span>{detailLinks.length} link</span><i className="bi bi-chevron-right"/></summary><div className="conversation-info-content">{detailLinks.length?detailLinks.map(url=><a key={url} href={url} target="_blank" rel="noopener noreferrer">{url}</a>):'Chưa có liên kết trong lịch sử đã tải.'}</div></details>
                    <button className="conversation-info-row" onClick={()=>openDetailView('all')}><i className="bi bi-calendar3"/><strong>Lịch sử cuộc trò chuyện</strong><i className="bi bi-chevron-right"/></button>
                    <details><summary className="conversation-info-row"><i className="bi bi-sliders"/><strong>Cài đặt cuộc trò chuyện</strong><i className="bi bi-chevron-right"/></summary><div className="conversation-info-content">{customizationPanel}<button disabled={!onToggleFavorite} onClick={onToggleFavorite}>{isFavorite?'Bỏ yêu thích':'Thêm vào yêu thích'}</button></div></details>
                    <details><summary className="conversation-info-row"><i className="bi bi-shield"/><strong>Bảo mật & quyền riêng tư</strong><i className="bi bi-chevron-right"/></summary><div className="conversation-info-content">Tên tài khoản: {chat.name}. Hồ sơ chỉ hiển thị dữ liệu máy chủ cung cấp.</div></details>
                    </div><button className="conversation-info-delete" onClick={onDelete}><i className="bi bi-trash"/> Xóa cuộc trò chuyện</button>
                    </>}
                    {chat.kind === 'group' && <section className="lyra-group-members">
                        <div className="lyra-group-tabs" aria-label="Nội dung nhóm">
                            {([['members','Thành viên','people'],['invite','Mời bạn bè','person-plus'],['settings','Quản lý','gear']] as const).map(([tab,label,icon])=><button type="button" key={tab} aria-pressed={groupTab===tab} onClick={()=>setGroupTab(tab)}><i className={`bi bi-${icon}`} /> {label}</button>)}
                        </div>
                        <div className="lyra-group-tab-content">
                        {groupTab==='settings' && customizationPanel}
                        {groupTab==='members' && <>
                        <div className="lyra-group-detail-heading">
                            <h3>Thành viên {displayMembers.length ? `(${displayMembers.length}${!completeRoster?' · đã biết':''})` : ''}</h3>
                            <button type="button" disabled={membersLoading} onClick={() => { void openDetails(); }}>
                                <i className="bi bi-arrow-clockwise" /> Làm mới
                            </button>
                        </div>
                        {membersLoading && <p className="lyra-small-note" role="status">Đang tải thành viên từ máy chủ...</p>}
                        {!membersLoading && membersError && <p className="lyra-small-note" role="status">{membersKnown ? 'Danh sách đã tải trước đó; chưa cập nhật được.' : 'Chưa xác định số thành viên: máy chủ chưa cung cấp danh sách.'}</p>}
                        {!membersLoading && !membersError && !membersKnown && <p className="lyra-small-note">Chưa có dữ liệu thành viên.</p>}
                        {displayMembers.some(m=>m.source!=='roster')&&<p className="lyra-small-note">API trả trưởng nhóm riêng trong trường own. Danh sách gồm các thành viên máy chủ cung cấp và trưởng nhóm; số lượng có thể chưa đầy đủ.</p>}
                        {(membersKnown||displayMembers.length>0) && <><label className="lyra-group-member-search"><i className="bi bi-search" aria-hidden="true" />
                            <input type="search" value={memberQuery} onChange={event => setMemberQuery(event.target.value)} placeholder="Tìm thành viên..." aria-label="Tìm thành viên nhóm" />
                        </label>
                        <div className="lyra-group-member-list">
                            {filteredMembers.map(member => <div key={member.name.toLowerCase()} className="lyra-group-member">
                                <span className="lyra-group-member-avatar">{member.name.slice(0, 2).toUpperCase()}</span>
                                <span>{member.name}{member.isSelf?' (Bạn)':''}<small className={member.isOwner?'lyra-room-owner-label':undefined}>{member.isOwner?'♛ Trưởng nhóm': 'Thành viên · chức vụ chưa được API cung cấp'}{member.source==='membership'?' · theo danh sách nhóm':member.source==='owner'?' · theo thông tin chủ phòng':''}</small></span>
                                {!member.isSelf&&<button type="button" className="lyra-group-mention" title={`Nhắc ${member.name} trong tin nhắn`} onClick={() => {
                                    setMentionRequest({id:Date.now(), text:`@${member.name} `});
                                    setDetailOpen(false);
                                }}><i className="bi bi-at" /> Nhắc tên</button>}
                            </div>)}
                        </div>
                        {!membersLoading && displayMembers.length > 0 && filteredMembers.length === 0 && <p className="lyra-small-note">Không tìm thấy thành viên.</p>}</>}

                        {observed.length>0 && <div className="lyra-observed-roster"><h3>Người đã nhắn trong nhóm ({observed.length})</h3><p>Không phải danh sách thành viên hiện tại.</p>{observed.map(name=><div className="lyra-group-member" key={name}><span className="lyra-group-member-avatar">{name.slice(0,2).toUpperCase()}</span><span>{name}</span></div>)}</div>}
                        </>}
                        {groupTab==='invite' && <>
                        <div className="lyra-group-invitation">
                            <h3>Mời vào nhóm</h3>
                            <label>Mã mời<input readOnly value={makeRoomInviteCode(chat.name)} onFocus={e=>e.target.select()} aria-label="Mã mời nhóm" /></label>
                            <button type="button" onClick={()=>void copyInvite('code')}><i className="bi bi-clipboard" /> Sao chép mã mời</button>
                            <label>Liên kết mời<input readOnly value={makeRoomInviteLink(chat.name,window.location.origin)} onFocus={e=>e.target.select()} aria-label="Liên kết mời nhóm" /></label>
                            <button type="button" onClick={()=>void copyInvite('link')}><i className="bi bi-link-45deg" /> Sao chép liên kết</button>
                            <small>Mã/link chỉ chứa tên phòng, không phải mã cấp quyền. Link localhost chỉ dùng trên cùng máy; bạn bè ở máy khác có thể dán mã vào mục Tham gia nhóm.</small>
                            <h3>Mời bạn bè</h3>
                            <input type="search" value={inviteQuery} onChange={e=>setInviteQuery(e.target.value)} placeholder="Tìm bạn bè..." aria-label="Tìm bạn bè để mời" />
                            <div className="lyra-invite-friends">
                                {inviteFriends.filter(f=>normalizeSearch(f.name).includes(normalizeSearch(inviteQuery))).map(f=><label key={f.id} className="lyra-invite-friend"><input type="checkbox" checked={inviteSelected.includes(f.id)} disabled={inviteBusy||Object.hasOwn(inviteResults,f.id)} onChange={e=>setInviteSelected(old=>e.target.checked?[...old,f.id]:old.filter(id=>id!==f.id))}/><span>{f.name}</span>{Object.hasOwn(inviteResults,f.id)&&<small role="status">{hasLinkedServerHistory(allMessages,f.id,inviteIds[f.id]??null)?'Có lời mời trong lịch sử máy chủ · chưa có ACK':inviteResults[f.id]}</small>}</label>)}
                                {!inviteFriends.some(f=>normalizeSearch(f.name).includes(normalizeSearch(inviteQuery)))&&<small>Không có bạn bè phù hợp.</small>}
                            </div>
                            <button type="button" disabled={inviteBusy||!inviteFriends.some(f=>inviteSelected.includes(f.id)&&!Object.hasOwn(inviteResults,f.id))} onClick={()=>void sendInvitations()}><i className="bi bi-send" /> {inviteBusy?'Đang gửi lời mời...':`Gửi lời mời (${inviteFriends.filter(f=>inviteSelected.includes(f.id)&&!Object.hasOwn(inviteResults,f.id)).length})`}</button>
                            <small>Gửi tin nhắn riêng; bạn bè cần tự xác nhận tham gia. Không tự gửi lại lời mời chưa có ACK.</small>
                        </div>
                        {groupFeedback && <p className="lyra-small-note" role="status">{groupFeedback}</p>}
                        </>}
                        {groupTab==='settings' && <>
                        <h3>Quản lý nhóm</h3><p className="lyra-small-note">Tên phòng trên máy chủ: {chat.name}</p>
                        <div className="lyra-group-rename">
                            <strong>Tên hiển thị nhóm</strong>
                            <p>{chat.localAlias??chat.name}</p>
                            {renameDraft===null?<button type="button" disabled={!onRenameGroup||!knownGroup} onClick={()=>{setRenameDraft(chat.localAlias??chat.name);setRenameFeedback('');}}><i className="bi bi-pencil-square"/> Đổi tên hiển thị</button>:<>
                                <input aria-label="Tên hiển thị mới" value={renameDraft} maxLength={80} onChange={e=>setRenameDraft(e.target.value)}/>
                                <div className="lyra-group-rename-actions"><button type="button" onClick={()=>{setRenameDraft(null);setRenameFeedback('');}}>Hủy</button><button type="button" onClick={()=>setRenameDraft(chat.name)}>Tên gốc</button><button type="button" disabled={!renameDraft.trim()} onClick={()=>{try{onRenameGroup?.(chat.name,renameDraft);setRenameDraft(null);setRenameFeedback('Đã lưu tên hiển thị trên thiết bị này.');}catch(error){setRenameFeedback(readableGroupError(error));}}}>Lưu</button></div>
                            </>}
                            <small>Chỉ đổi tên hiển thị cho tài khoản này trên trình duyệt. API chưa hỗ trợ đổi tên chung; mã mời và lịch sử vẫn dùng tên phòng gốc.</small>
                            {renameFeedback&&<p role="status">{renameFeedback}</p>}
                        </div>
                        <GroupRoleOverview owner={roomOwner} reportedOwner={reportedOwner} ownership={ownership} loading={membersLoading} onRefresh={()=>{void openDetails();}}/>
                        {roomError && roomError!==history?.error && <p role="alert" className="login-error">{roomError}</p>}
                        {ownership==='owner' ? <><button type="button" className="lyra-group-leave-trigger" disabled={!canDisband||leaveBusy} onClick={()=>void handleDisband()}><i className="bi bi-trash3"/> {leaveBusy?'Đang giải tán…':'Giải tán nhóm'}</button>{!canDisband&&<p className="lyra-small-note">Máy chủ chưa cung cấp API giải tán nhóm.</p>}</> : ownership==='unknown' ? <p className="lyra-small-note">Cần xác minh trưởng nhóm trước khi rời.</p> : !leaveConfirm ? (
                            <button type="button" className="lyra-group-leave-trigger" disabled={inviteBusy || !onLeaveRoom} onClick={() => { setRoomError(''); setLeaveConfirm(true); }}>
                                <i className="bi bi-box-arrow-right" /> Rời nhóm
                            </button>
                        ) : (
                            <div className="lyra-group-leave-confirm">
                                <strong>Bạn chắc chắn muốn rời nhóm?</strong>
                                <p>Chỉ xóa nhóm khỏi danh sách nếu máy chủ xác nhận OUT_ROOM thành công.</p>
                                <div>
                                    <button type="button" disabled={leaveBusy} onClick={() => { setLeaveConfirm(false); setRoomError(''); }}>Hủy</button>
                                    <button type="button" disabled={leaveBusy} onClick={() => { void handleLeave(); }}>
                                        {leaveBusy ? 'Đang rời nhóm...' : 'Xác nhận rời nhóm'}
                                    </button>
                                </div>
                            </div>
                        )}
                        </>}
                        </div>
                    </section>}
                    {chat.kind==='group'&&<button className="lyra-main-action" onClick={() => setDetailOpen(false)}><i className="bi bi-chat-dots" /> Quay lại trò chuyện</button>}
                </section>
            </div>}
            {favoriteMode && <div className="favorite-tabs"><button className={favoriteView==='all'?'active':''} onClick={()=>setFavoriteView('all')}><i className="bi bi-chat-dots"/> Cuộc trò chuyện</button>{chat.kind==='group'&&<button onClick={()=>{setGroupTab('members');void openDetails();}}><i className="bi bi-people"/> Thành viên</button>}<button className={favoriteView==='media'?'active':''} onClick={()=>setFavoriteView('media')}><i className="bi bi-paperclip"/> Tệp tin</button></div>}
            {historySyncWarning&&(chat.kind!=='group'||selfVerified)&&<div className="lyra-history-sync-warning" role="status"><span>{historySyncWarning}</span><button type="button" onClick={onDismissHistorySyncWarning} aria-label="Đóng thông báo đồng bộ">×</button></div>}
            {(chat.kind!=='group'||selfVerified)?<MessageList
                key={`history:${currentUserId}:${chat.id}`}
                chatId={chat.id}
                currentUserId={currentUserId}
                username={chat.name}
                messagePreferences={messagePreferences}
                onMessagePreferences={onMessagePreferences}
                clearedAt={customization?.clearedAt}
                isPeopleChat={chat.kind === 'people'}
                onReply={setReplyTo}
                requestedView={favoriteMode?favoriteView:detailView.view}
                requestedViewSequence={detailView.sequence}
                toolsOpen={toolsOpen}
                onCloseTools={() => setToolsOpen(false)}
            />:<div className="lyra-groups-empty" role="status"><strong>Đang xác minh quyền truy cập nhóm</strong><p>Lịch sử chỉ hiển thị khi máy chủ xác nhận bạn là thành viên.</p><button type="button" disabled={membersLoading} onClick={()=>void dispatch(fetchRoomChatHistory({username:chat.name,chatId:chat.id,page:1,force:true}))}>Làm mới quyền thành viên</button></div>}

            <MessageInput
                key={`composer:${currentUserId}:${chat.id}`}
                chatId={chat.id}
                currentUserId={currentUserId}
                quickEmoji={customization?.emoji??"👍"}
                isGroup={chat.kind === 'group'}
                groupAccessVerified={chat.kind!=='group'||selfVerified}
                replyTo={replyTo}
                mentionRequest={mentionRequest}
                onCancelReply={() => setReplyTo(null)}
                onMessageSent={onMessageSent}
            />
        </main>
    )
}
