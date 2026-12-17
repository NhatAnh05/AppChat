import { isSoftDisbanded, onSoftDisband, parseSoftDisband } from './services/softGroupDisband.ts';
import { sameMediaTransmission } from './services/mediaTransmission.ts';
import { canReceiveGroupMessage, verifiedGroupRole, verifiedGroupNames, hasVerifiedGroupMembership, GroupMembershipEvents, type GroupFilter } from './services/groupMembershipEvents.ts';
import { groupDisbandEvent, parseDisbandNotice } from './services/groupDisbandProtocol.ts';
import { canonicalRoomName, confirmRoomAccess, rejectRoomAccess, onRoomAccessDenied, roomAccessDenied, roomAccessVersion, roomAccessUnverified } from './services/roomAccessState.ts';
import { performVerifiedRoomMembership } from './services/roomMembershipRecovery.ts';
import { rememberMembership, type RecentMembership } from "./services/groupManagement.ts";
import {startHybridMediaResponder} from './services/hybridMediaTransport.ts';
import {ArchivePage} from "./components/ArchivePage";
import {NotificationPage} from "./components/NotificationPage";
import { readPreferences as readUserPreferences, savePreferences as saveUserPreferences } from "./services/userPreferences";
import {readCustomizations,saveCustomizations,updateCustomization,afterClear,type ChatCustomization} from './services/chatCustomization';
import GroupCallOverlay from "./components/GroupCallOverlay";
import CallOverlay from './components/CallOverlay';
import {isCallPacket} from './services/callTransport';
import {requestCall} from './services/callEvents';
import { peopleChatService, canSendBackgroundControls } from "./services/peopleChatService";
import { makeControl } from "./services/messageInteractions";
import { FavoriteDirectory } from "./components/FavoriteDirectory";
import { FolderDirectory } from "./components/FolderDirectory";

import { CallDirectory } from "./components/CallDirectory";
import { currentSessionSignal, isCurrentSession, assertCurrentSession } from './services/sessionScope.ts';
import { parseChatTime, formatChatTime } from "./utils/chatTime";
import {useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef, type FormEvent} from "react";
import {useDispatch, useSelector, useStore} from "react-redux";
import { Navigate, Route, Routes, useNavigate, useLocation } from "react-router-dom";
import { ChatList } from "./components/ChatList";
import { GroupDashboard } from "./components/GroupDashboard";
import { ContactDirectory } from "./components/ContactDirectory";
import { Sidebar } from "./components/Sidebar";
import { SettingsDialog } from "./components/SettingsDialog";
import { Login } from "./components/Login";
import { Register } from "./components/Register";
import ChatWindow from "./components/ChatWindow";
import {clearCredentials, setCredentials,} from "./features/auth/authSlice";
import { AuthInitializer } from "./features/auth/AuthInitializer";
import { contactService } from "./services/contactService";
import { directoryCandidates, personalContactEntries, hasDirectConversation, isDirectConversationMessage, isVerifiedRoomMember, readSavedContacts, saveSavedContacts, readRoomHints, rememberRoomHint } from "./services/personalDirectory.ts";
import { readStableContactList } from "./services/contactListSync";
import { groupDisplayName, readGroupAliases, updateGroupAlias } from "./services/groupLocalPreferences.ts";
import { resolveRoomJoinInput } from "./services/groupInvitation.ts";
import { getRoomHistory, leaveRoom, disbandRoom, softDisbandRoom } from "./services/roomChatService.ts";
import { MAX_ROOM_NAME_LENGTH } from "./services/createRoomProtocol.ts";
import { mapRoomMessage, roomChatId, parseRoomHistoryResponse } from "./services/roomChatProtocol.ts";
import { assertGroupCanLeave, makeGroupContact, readableGroupError, sameGroupName } from "./services/groupManagement.ts";
import type { UserListItem } from "./services/contactService";
import {setContactsError, setContactsLoading, setFriends, setGroups, addGroup, removeGroup} from "./features/contacts/contactsSlice";
import { seedRoomSnapshot, addMessage, fetchPeopleChatHistory, fetchRoomChatHistory, importLocalMessages, clearConversationMessages, invalidateRoomMembership } from "./features/messages/messagesSlice";
import { websocketService, type ApiLogEntry, type WebSocketState } from "./services/websocket";
import type { AppDispatch, RootState } from "./store/store";
import type { Chat, ChatMessage } from "./types/chat";
import type { ContactEntry } from "./types/contact";
import "./App.css";
import { parseServerChatMessage, realtimeMessageId } from './services/serverMessage.ts';
import { GroupRealtimeBuffer } from './services/groupRealtimeBuffer.ts';
import { RoomHistoryHintQueue, roomBroadcastNeedsHistory, roomHistoryHint, newRoomHistoryRows } from './services/roomRealtimeHistory.ts';
import { activityKey, reconnectHistoryPlan } from './services/reconnectHistoryPlan.ts';
import { isHistoryUnsupported } from './services/chatHistoryTransport.ts';
import { decodeChatContent } from "./services/chatContentCodec";
import { mediaMessagePreview } from "./services/mediaMessage";
import { visibleMessageContent } from "./services/messageInteractions";
import {userService} from "./services/userService.ts";
import { parseChatBackup, MAX_CHAT_BACKUP_BYTES } from "./services/chatBackup.ts";
import { readPreferences, savePreferences, isHidden, type MessagePreferences } from "./services/p4MessageTools.ts";
import { isUserMessage } from "./services/messageWorkspace.ts";
import { visibleConversationId, conversationIsFocused } from './services/chatReadVisibility.ts';
import { addNotice, addMembershipNotice, messageNotice, notices, unlockNoticeSound, markConversationNoticesRead } from "./services/notificationCenter.ts";
import { PRESENCE_REFRESH_MS, CONTACT_LIST_REFRESH_MS, CONTACT_LIST_EVENT_MIN_MS } from "./services/chatRefreshPolicy.ts";
import { logoutCurrentSession } from "./services/logoutService.ts";
import { setContactOnline, clearOnlineStatuses, expireOnlineStatuses, recordContactIncoming } from "./features/contacts/contactsSlice";
import { getConnectionState, subscribeConnectionState } from "./services/connectionHealth.ts";
import { getChatUnread, getTotalUnreadForChats, markChatRead, markChatUnread, isManuallyUnread, readUnreadLedger, recordIncomingMessage,
    reconcileUnreadMessages, reconcileUnreadNotices, saveUnreadLedger } from "./services/unreadNotifications.ts";

function mapUserToContact(item: UserListItem, type: "friend" | "group"): ContactEntry {
    return {
        id: item.name,
        name: item.name,
        initials: item.name.trim().slice(0, 2).toUpperCase(),
        color: type === "friend" ? "#46978a" : "#5e7893",
        detail: item.actionTime,
        online: undefined,
    };
}

function mapContactToChat(contact: ContactEntry, kind: "people" | "group"): Chat {
    return {
        id: kind === 'group' ? roomChatId(contact.id) : contact.id,
        name: contact.name,
        avatar: contact.initials,
        avatarColor: contact.color,
        actionTime: contact.detail,
        lastMessage: "",
        time: "",
        online: contact.online,
        recentIncomingAt: contact.recentIncomingAt,
        kind,
    };
}


function ChatWorkspace({ currentUserId }: { currentUserId: string }) {
    const dispatch = useDispatch<AppDispatch>();
    const [session] = useState(currentSessionSignal);
    useEffect(()=>startHybridMediaResponder(currentUserId,session),[currentUserId,session]);
    const navigate = useNavigate();
    const store = useStore<RootState>();

    const [query, setQuery] = useState("");
    const [groupFilter,setGroupFilter]=useState<GroupFilter>("all");
    const disbandEvent=groupDisbandEvent(import.meta.env?.VITE_GROUP_DISBAND_EVENT);
    const [groupSearchNames,setGroupSearchNames]=useState<string[]>([]);
    const [groupAliases,setGroupAliases]=useState(()=>readGroupAliases(currentUserId));
    const renameLocalGroup=(room:string,name:string)=>{
        assertCurrentSession(session);
        if(!store.getState().contacts.groups.some(g=>sameGroupName(g.id,room)))throw new Error("Bạn chưa tham gia nhóm này.");
        setGroupAliases(updateGroupAlias(currentUserId,groupAliases,room,name));
    };
    const location = useLocation();
    const initialInvite = new URLSearchParams(location.search).get("invite");
    const [composeOpen, setComposeOpen] = useState(Boolean(initialInvite));
    const [composeMode, setComposeMode] = useState<"people" | "group" | "join">(initialInvite ? "join" : "people");
    const [composeValue, setComposeValue] = useState(initialInvite?.slice(0,450) ?? "");
    const saveContactOnCompose=useRef(false);
    const [savedContacts,setSavedContacts]=useState(()=>readSavedContacts(currentUserId));
    const [historySyncWarnings,setHistorySyncWarnings]=useState<Record<string,string>>({});
    const savedContactsRef=useRef(savedContacts);
    const candidateChecks=useRef(new Map<string,{activity:string;at:number;verified:boolean}>());
    const [composeBusy, setComposeBusy] = useState(false);
    const [composeError, setComposeError] = useState("");
    useEffect(() => {
        if (!initialInvite || composeBusy) return;
        // React Router links keep the authenticated socket and Redux workspace alive.
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Prefill from an external navigation, including links clicked inside an already mounted chat.
        setComposeMode("join");
        setComposeValue(initialInvite.slice(0,450));
        setComposeError("");
        setComposeOpen(true);
        // Consume only after opening the confirmation UI, never auto JOIN_ROOM.
        navigate("/chat", {replace:true});
    }, [initialInvite,composeBusy,navigate]);
    let joinPreview='';
    if(composeMode==='join'&&composeValue.trim()) {
        try{joinPreview=resolveRoomJoinInput(composeValue);}catch{/* validation on submit */}
    }
    const [groupNotice, setGroupNotice] = useState("");
    const [logoutBusy, setLogoutBusy] = useState(false);
    const [apiLogOpen, setApiLogOpen] = useState(false);
    const [notificationsOpen, setNotificationsOpen] = useState(false);
    const [noticeRows,setNoticeRows]=useState(()=>notices(currentUserId));
    useEffect(()=>{const refresh=()=>setNoticeRows(notices(currentUserId));refresh();window.addEventListener('lyra:notices',refresh);window.addEventListener('pointerdown',unlockNoticeSound);return()=>{window.removeEventListener('lyra:notices',refresh);window.removeEventListener('pointerdown',unlockNoticeSound)}},[currentUserId]);
    const [archivedIds, setArchivedIds] = useState<string[]>(() => {try {const ids=JSON.parse(localStorage.getItem(`lyra-archive-${currentUserId}`)||'[]');return Array.isArray(ids)?ids.filter((id:unknown)=>typeof id==='string'):[];}catch{return [];}});
    useEffect(()=>{try{localStorage.setItem(`lyra-archive-${currentUserId}`,JSON.stringify(archivedIds));}catch{console.warn('Không thể lưu trữ hội thoại trên thiết bị');}},[archivedIds,currentUserId]);
    const toggleArchive=(id:string)=>setArchivedIds(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
    const [apiLogs, setApiLogs] = useState<ApiLogEntry[]>([]);
    const apiLogBuffer = useRef<ApiLogEntry[]>([]);
    const [connectionStatus, setConnectionStatus] = useState<WebSocketState>(websocketService.getStatus());
    const [authConnectionState, setAuthConnectionState] = useState(getConnectionState());
    const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
        try { const value = JSON.parse(localStorage.getItem(`lyra-pins-${currentUserId}`) || "[]"); return Array.isArray(value) ? value.filter((id:unknown)=>typeof id === "string") : []; }
        catch { return []; }
    });
    const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
    const [custom,setCustom]=useState(()=>readCustomizations(currentUserId));
    const customRef=useRef(custom);
    const changeCustom=(id:string,patch:ChatCustomization)=>{const next=updateCustomization(customRef.current,id,patch);customRef.current=next;setCustom(next);saveCustomizations(currentUserId,next);};
    const markUnread=(id:string)=>{if(selectedChat?.id===id)setSelectedChat(null);setUnreadLedger(old=>markChatUnread(old,id));};
    const deleteChat=(id:string)=>{if(!window.confirm('Xóa lịch sử hiển thị trên thiết bị này? Dữ liệu máy chủ không bị xóa.'))return;changeCustom(id,{clearedAt:Date.now(),pinned:false});setUnreadLedger(old=>markChatRead(old,id));markConversationNoticesRead(currentUserId,id);if(selectedChat?.id===id)setSelectedChat(null);};
    const [contactsInitialized, setContactsInitialized] = useState(false);
    const [roomBuffer] = useState(()=>new GroupRealtimeBuffer());
    const [roomHistoryHints] = useState(()=>new RoomHistoryHintQueue());
    useEffect(()=>{const clear=()=>roomHistoryHints.clear();session.addEventListener("abort",clear,{once:true});return()=>{session.removeEventListener("abort",clear);clear();};},[roomHistoryHints,session]);
    const [membershipEvents]=useState(()=>new GroupMembershipEvents());
    const memberRefreshTimes=useRef(new Map<string,number>());
    const disbandRefreshes=useRef(new Set<string>());
    const receivedGroupEvents=useRef(new Set<string>());
    const groupRevision = useRef(0);
    const recentMembership=useRef(new Map<string,RecentMembership>());
    const composeInFlight=useRef(false);
    const contactsRefresh = useRef<Promise<UserListItem[]|null>|null>(null);
    const lastContactAttempt=useRef(0);
    const requestContactRefresh=useRef<()=>void>(()=>{});
    const lastActivitySnapshot = useRef<Map<string,string>|null>(null);
    const selectedForSync = useRef<Chat|null>(null);
    const visibleForRead = useRef<string|null>(null);
    useLayoutEffect(()=>{selectedForSync.current=selectedChat;},[selectedChat]);
    const [presenceError, setPresenceError] = useState<string | null>(null);
    const [presenceChecking, setPresenceChecking] = useState(false);
    const [unreadLedger, setUnreadLedger] = useState(() => readUnreadLedger(currentUserId));
    const [messagePreferences,setMessagePreferences]=useState(()=>readPreferences(currentUserId));
    const changeMessagePreferences=(next:MessagePreferences)=>{
        assertCurrentSession(session);
        savePreferences(currentUserId,next);
        setMessagePreferences(next);
    };
    const [activeSection, setActiveSection] = useState("Tin nhắn");
    const [settingsOpen, setSettingsOpen] = useState(false);
    const visibleChatId = visibleConversationId(activeSection, selectedChat?.id ?? null, notificationsOpen, settingsOpen, composeOpen || apiLogOpen);
    useLayoutEffect(()=>{visibleForRead.current=visibleChatId;},[visibleChatId]);
    const [searchingUser, setSearchingUser] = useState(false);
    const [theme, setTheme] = useState<"light" | "dark">(() => localStorage.getItem("lyra-theme") === "dark" ? "dark" : "light");
    const [preferences,setPreferences]=useState(()=>readUserPreferences(currentUserId));
    useEffect(()=>{const refresh=()=>setPreferences(readUserPreferences(currentUserId));window.addEventListener('lyra:settings',refresh);return ()=>window.removeEventListener('lyra:settings',refresh);},[currentUserId]);
    useEffect(()=>{const mq=window.matchMedia('(prefers-color-scheme: dark)');const apply=()=>setTheme(preferences.theme==='system'?(mq.matches?'dark':'light'):preferences.theme);apply();mq.addEventListener('change',apply);return ()=>mq.removeEventListener('change',apply);},[preferences.theme]);

    const friends = useSelector((state: RootState) => state.contacts.friends);
    const groups = useSelector((state: RootState) => state.contacts.groups);
    const contactsLoading = useSelector((state: RootState) => state.contacts.loading);
    const contactsError = useSelector((state: RootState) => state.contacts.error);
    const historyByChat = useSelector((state: RootState) => state.messages.historyByChat);
    useEffect(() => websocketService.onStatus(setConnectionStatus), []);
    useEffect(() => {
        if (isCurrentSession(session) && connectionStatus !== 'CONNECTED') dispatch(clearOnlineStatuses());
    }, [connectionStatus, dispatch, session]);
    useEffect(() => subscribeConnectionState(state => {
        setAuthConnectionState(state);
        if (state === 'signed-out') {
            dispatch(clearCredentials());
            navigate('/login', {replace:true});
        }
    }), [dispatch, navigate]);
    // Lưu nhật ký trong ref: không render lại TOÀN BỘ trang chat theo mỗi frame WebSocket.
    // Chỉ cập nhật React state khi cửa sổ Nhật ký thực sự mở.
    useEffect(() => websocketService.onLog(entry => {
        apiLogBuffer.current = [...apiLogBuffer.current.slice(-199), entry];
        if (apiLogOpen) setApiLogs([...apiLogBuffer.current]);
    }), [apiLogOpen]);
    useEffect(() => { try { localStorage.setItem(`lyra-pins-${currentUserId}`, JSON.stringify(pinnedIds)); } catch { console.warn("Không thể lưu yêu thích"); } }, [pinnedIds, currentUserId]);
    const toggleFavorite = (id:string) => { setPinnedIds(old=>old.includes(id)?old.filter(item=>item!==id):[...old,id]); };
    const messages = useSelector((state: RootState) => state.messages.messages);
    useEffect(() => saveUnreadLedger(currentUserId, unreadLedger), [currentUserId, unreadLedger]);
    // Backend APIs 1–5 have no read-receipt endpoint. Track client-side unread state per account.
    const loadedChatIds = useMemo(() => Object.entries(historyByChat)
        .filter(([, history]) => history.loadedPages.includes(1) || Boolean(history.error))
        .map(([chatId]) => chatId), [historyByChat]);
    // Mỗi hội thoại được baseline khi trang đầu tải xong; không chờ toàn bộ danh bạ.
    // Nếu chờ tất cả bạn bè, unread có thể không khởi tạo vì chỉ chat đang mở được tải lịch sử.
    const baselineReady = contactsInitialized && loadedChatIds.length > 0;
    useEffect(() => {
        const visible = conversationIsFocused(document.visibilityState, document.hasFocus());
        // The ledger is persistent event history, not derived display state. Reconcile
        // committed Redux snapshots and browser visibility after each relevant update.
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Synchronize the persistent unread ledger with external history.
        setUnreadLedger(previous => reconcileUnreadNotices(
            reconcileUnreadMessages(previous, messages, currentUserId, loadedChatIds, baselineReady, visibleChatId, visible),
            noticeRows, messages, visibleChatId, visible));
    }, [messages, currentUserId, loadedChatIds, baselineReady, visibleChatId, noticeRows]);
    useEffect(() => {
        const markVisibleConversation = () => {
            if (conversationIsFocused(document.visibilityState, document.hasFocus()) && visibleChatId) {
                setUnreadLedger(previous => markChatRead(previous, visibleChatId));
                markConversationNoticesRead(currentUserId,visibleChatId);
            }
        };
        // Also mark the chat as read when it is opened directly (search/join/restore),
        // rather than waiting for a new focus or visibilitychange event.
        markVisibleConversation();
        window.addEventListener('focus', markVisibleConversation);
        document.addEventListener('visibilitychange', markVisibleConversation);
        return () => {
            window.removeEventListener('focus', markVisibleConversation);
            document.removeEventListener('visibilitychange', markVisibleConversation);
        };
    }, [visibleChatId,currentUserId]);

    const notifyRoomMessage=useCallback((message:ChatMessage,before:ChatMessage[])=>{
        const notice=messageNotice(currentUserId,message,before,true);
        const activeId=visibleForRead.current;
        const focused=conversationIsFocused(document.visibilityState,document.hasFocus());
        const visible=activeId?.trim().toLowerCase()===message.chatId.trim().toLowerCase()&&focused;
        const muted=!!customRef.current[message.chatId]?.muted;
        if(notice&&(!visible||notice.kind==='reaction')){
            addNotice(currentUserId,notice,muted);
            if(!muted&&!visible&&document.visibilityState==='visible')setGroupNotice(notice.title);
        }
        if(!isUserMessage(message))return;
        setUnreadLedger(previous=>recordIncomingMessage(previous,message,currentUserId,activeId,focused));
    },[currentUserId]);

    const queueRoomHistoryHint=useCallback((data:NonNullable<ReturnType<typeof parseServerChatMessage>>,group:ContactEntry,receivedAt=Date.now())=>{
        const chatId=roomChatId(group.id);
        const before=store.getState().messages.messages;
        const known=new Set(before.filter(row=>row.chatId===chatId).map(row=>row.id));
        const accessVersion=roomAccessVersion(group.id);
        let successfulReads=0;
        const active=()=>isCurrentSession(session)&&!roomAccessDenied(group.id)&&roomAccessVersion(group.id)===accessVersion&&store.getState().contacts.groups.some(g=>g.id===group.id);
        roomHistoryHints.enqueue(group.id,roomHistoryHint(data,receivedAt),async (hints,isActive)=>{
            if(!isActive()||!active())return 'stop';
            if(!websocketService.isAuthenticated()||store.getState().messages.historyByChat[chatId]?.loading)return 'retry';
            const result=await dispatch(fetchRoomChatHistory({username:group.id,chatId,page:1,force:true}));
            if(!isActive()||!active())return 'stop';
            if(!fetchRoomChatHistory.fulfilled.match(result))return 'retry';
            successfulReads++;
            const state=store.getState().messages;
            if(roomAccessUnverified(group.id)||!hasVerifiedGroupMembership(state.historyByChat[chatId],currentUserId))return 'stop';
            if(state.historyByChat[chatId]?.requestId!==result.meta.requestId)return 'retry';
            const committedIds=new Set(result.payload.messages.map(row=>row.id));
            const matched=newRoomHistoryRows(state.messages.filter(row=>committedIds.has(row.id)),chatId,known,hints);
            for(const row of matched){
                if(!canReceiveGroupMessage(state.historyByChat[chatId],currentUserId,row.senderId))continue;
                const key=JSON.stringify([chatId.toLowerCase(),row.id]);
                if(receivedGroupEvents.current.has(key))continue;
                receivedGroupEvents.current.add(key);
                if(receivedGroupEvents.current.size>5000)receivedGroupEvents.current.delete(receivedGroupEvents.current.values().next().value!);
                notifyRoomMessage(row,before);
            }
            // A replay need not correspond to a new row. At most two successful
            // reads per burst; ordinary polling/reconnect covers later commits.
            return matched.length||successfulReads>=2?'done':'retry';
        });
    },[currentUserId,dispatch,notifyRoomMessage,roomHistoryHints,session,store]);

    const publishRoomMessage = useCallback((data: ReturnType<typeof parseServerChatMessage>, group:ContactEntry, receivedAt=Date.now(), buffered=false) => {
        if (!data || !isCurrentSession(session) || (roomAccessDenied(group.id)||roomAccessUnverified(group.id))) return;
        if(!canReceiveGroupMessage(store.getState().messages.historyByChat[roomChatId(group.id)],currentUserId,data.name))return;
        if(roomBroadcastNeedsHistory(data)){queueRoomHistoryHint(data,group,receivedAt);return;}
        const incoming = mapRoomMessage(data, group.id);
        if (!incoming) return;
        const live = {...incoming, id:realtimeMessageId(data), createdAt:data.createAt??new Date(receivedAt).toISOString(), orderAt:new Date(receivedAt).toISOString()};
        const eventKey=JSON.stringify([live.chatId.toLowerCase(),live.id]);
        if(receivedGroupEvents.current.has(eventKey))return;
        receivedGroupEvents.current.add(eventKey);
        if(receivedGroupEvents.current.size>5000)receivedGroupEvents.current.delete(receivedGroupEvents.current.values().next().value!);
        const before=store.getState().messages.messages;
        const existing=before.find(m=>m.chatId===live.chatId&&(m.id===live.id||m.reconciledLiveId===live.id||sameMediaTransmission(m,live)));
        if(!existing)dispatch(addMessage(live));
        const merged=store.getState().messages.messages.find(row=>row.chatId===live.chatId&&(row.id===live.id||row.reconciledLiveId===live.id||sameMediaTransmission(row,live)));
        if(!merged&&!existing)return; // reconciled provisional replay was dropped
        const message=merged??existing??live;
        // A buffered live packet may already have been merged by the roster/history read.
        // It still needs one notification, unless it is a stale historical replay.
        if((existing||before.some(old=>old.chatId===message.chatId&&old.id===message.id))&&(!buffered||Math.abs(receivedAt-parseChatTime(message.createdAt))>300_000))return;
        notifyRoomMessage(message,before);

    },[currentUserId,dispatch,session,store,notifyRoomMessage,queueRoomHistoryHint]);

    // Receive realtime events on the authenticated socket; only known room membership can publish.
    useEffect(() => websocketService.on("SEND_CHAT", (message) => {
        if (!isCurrentSession(session) || !websocketService.isAuthenticated() || message.status === "error") return;
        const data=parseServerChatMessage(message.data);
        if(!data||isCallPacket(data.mes))return;
        if(data.name.trim().toLowerCase()===currentUserId.trim().toLowerCase())return;
        if(data.type===1) {
            if(roomAccessDenied(data.to))return;
            const marker=parseSoftDisband(decodeChatContent(data.mes));
            if(marker){
                // Do not trust the packet itself. Read the server history and owner.
                const group=store.getState().contacts.groups.find(g=>sameGroupName(g.id,data.to));
                const snapshot=group&&store.getState().messages.historyByChat[roomChatId(group.id)];
                const owner=snapshot?.roomOwner??snapshot?.roomReportedOwner;
                const key=data.to.trim().toLowerCase();
                if(group&&sameGroupName(marker.room,data.to)&&(!owner||sameGroupName(owner,data.name))&&!disbandRefreshes.current.has(key)) {
                    disbandRefreshes.current.add(key);
                    void getRoomHistory(data.to,1,{signal:session,fallbackOnMalformed:false,fallbackOnTimeout:false}).catch(()=>{}).finally(()=>disbandRefreshes.current.delete(key));
                }
                return;
            }
            const group=store.getState().contacts.groups.find(entry=>sameGroupName(entry.id,data.to));
            if(group&&roomBroadcastNeedsHistory(data)){queueRoomHistoryHint(data,group);return;}
            if(group&&!roomAccessUnverified(group.id)&&canReceiveGroupMessage(store.getState().messages.historyByChat[roomChatId(group.id)],currentUserId,data.name))publishRoomMessage(data,group);
            else {
                // Unsolicited traffic for a room outside our directory is not a join signal.
                if(!group)return;
                roomBuffer.push(data);
                const key=group.id.toLowerCase(),now=Date.now();
                if(now-(memberRefreshTimes.current.get(key)??0)>5000){
                    memberRefreshTimes.current.set(key,now);
                    void dispatch(fetchRoomChatHistory({username:group.name,chatId:roomChatId(group.id),page:1,force:true}));
                }
            }
            return;
        }
        if(data.to.trim().toLowerCase()!==currentUserId.trim().toLowerCase())return;
        const currentFriends=store.getState().contacts.friends;
        const chatId=currentFriends.find(friend=>sameGroupName(friend.id,data.name))?.id??data.name;
        const incomingMessage={
            id:realtimeMessageId(data),chatId,senderId:data.name,senderName:data.name,
            recipientId:data.to,recipientName:data.to,content:decodeChatContent(data.mes),
            createdAt:data.createAt??new Date().toISOString(),orderAt:new Date().toISOString(),type:0,
        };
        if(isDirectConversationMessage(incomingMessage,currentUserId,chatId)&&!currentFriends.some(friend=>sameGroupName(friend.id,chatId))) {
            dispatch(setFriends([...currentFriends,mapUserToContact({name:data.name,type:0,actionTime:''},'friend')]));
        }
        if(store.getState().messages.messages.some(m=>m.chatId===chatId&&(m.id===incomingMessage.id||m.reconciledLiveId===incomingMessage.id||sameMediaTransmission(m,incomingMessage))))return;
        const before=store.getState().messages.messages;
        dispatch(addMessage(incomingMessage));
        const reconciled=store.getState().messages.messages.find(row=>row.chatId===chatId&&(row.id===incomingMessage.id||row.reconciledLiveId===incomingMessage.id||sameMediaTransmission(row,incomingMessage)));
        if(!reconciled||before.some(row=>row.chatId===chatId&&row.id===reconciled.id))return;
        dispatch(recordContactIncoming({id:chatId,at:Date.now()}));
        const notice=messageNotice(currentUserId,incomingMessage,before,false);
        const activeId=visibleForRead.current;
        const focused=conversationIsFocused(document.visibilityState,document.hasFocus());
        const visible=activeId?.trim().toLowerCase()===chatId.trim().toLowerCase()&&focused;
        if(notice&&(!visible||notice.kind==='reaction'))addNotice(currentUserId,notice,!!customRef.current[chatId]?.muted);
        if(!isUserMessage(incomingMessage))return;
        if(data.id!==undefined && canSendBackgroundControls())void peopleChatService.sendMessage(currentUserId,chatId,makeControl("delivered",String(data.id)),store.getState().messages.messages.filter(m=>m.chatId===chatId).map(m=>m.id)).catch(()=>{});
        setUnreadLedger(previous=>recordIncomingMessage(previous,incomingMessage,currentUserId,
            activeId,focused));

    }),[currentUserId,dispatch,publishRoomMessage,queueRoomHistoryHint,roomBuffer,store,session]);

    // Explicit check allows a user to verify the teacher server's real response.
    // No simulated/guessed Online state when the server does not answer.
    const checkSelectedPresence = async (username: string) => {
        setPresenceError(null);
        setPresenceChecking(true);
        try {
            assertCurrentSession(session);
            const online = await userService.checkUserOnline(username);
            assertCurrentSession(session);
            dispatch(setContactOnline({ id: username, online, checkedAt: Date.now() }));
            return online;
        } catch (error) {
            const reason = error instanceof Error ? error.message : 'Không xác định được phản hồi từ máy chủ.';
            if (isCurrentSession(session)) {
                dispatch(setContactOnline({id:username,online:undefined}));
                if (selectedForSync.current?.id === username) setPresenceError(reason);
            }
            console.warn('[LyraChat] Kiểm tra trạng thái thất bại:', username, reason);
            return undefined;
        } finally {
            if (isCurrentSession(session)) setPresenceChecking(false);
        }
    };

    // Chỉ kiểm tra người đang trò chuyện. Không quét nền cả danh bạ mỗi 15 giây:
    // phần lớn API online không có requestId nên một danh sách dài dễ nghẽn WebSocket.
    useEffect(() => {
        const activeId = selectedChat?.kind === 'people' ? selectedChat.id : null;
        if (!activeId || connectionStatus !== 'CONNECTED' || !contactsInitialized) return;
        let cancelled = false;
        let checking = false;
        const checkActive = async () => {
            if (!isCurrentSession(session) || cancelled || checking || !websocketService.isAuthenticated() ||
                userService.isOnlineCheckUnsupported() || !navigator.onLine ||
                document.visibilityState !== 'visible') return;
            checking = true;
            try {
                const online = await userService.checkUserOnline(activeId);
                if (!cancelled && isCurrentSession(session) && websocketService.isAuthenticated()) {
                    dispatch(setContactOnline({id: activeId, online, checkedAt: Date.now()}));
                    setPresenceError(null);
                }
            } catch (error) {
                if (!cancelled && isCurrentSession(session)) {
                    dispatch(setContactOnline({id:activeId,online:undefined}));
                    setPresenceError(error instanceof Error ? error.message : 'Không kiểm tra được trạng thái.');
                }
            } finally { checking = false; }
        };
        void checkActive();
        const interval = window.setInterval(() => void checkActive(), PRESENCE_REFRESH_MS);
        const focus = () => { void checkActive(); };
        window.addEventListener('focus',focus);
        return () => { cancelled = true; window.clearInterval(interval); window.removeEventListener('focus',focus); };
    }, [currentUserId, connectionStatus, contactsInitialized, selectedChat?.id, selectedChat?.kind, dispatch, session]);

    useEffect(() => {
        const expire = () => { if (isCurrentSession(session)) dispatch(expireOnlineStatuses(Date.now())); };
        const timer = window.setInterval(expire, 15_000);
        window.addEventListener('focus',expire);
        return () => { window.clearInterval(timer); window.removeEventListener('focus',expire); };
    }, [dispatch, session]);

    // Không tải lịch sử của toàn bộ danh bạ khi đăng nhập.
    // CHAT_PEOPLE_GET_MES không có request ID nên các yêu cầu phải tuần tự;
    // tải hàng loạt sẽ chặn cuộc trò chuyện đang được người dùng mở.
    // ChatWindow tải trang đầu khi người dùng chọn một cuộc trò chuyện.

    const verifiedGroups=useMemo(()=>groups.filter(group=>!roomAccessDenied(group.id)&&!roomAccessUnverified(group.id)&&
        hasVerifiedGroupMembership(historyByChat[roomChatId(group.id)],currentUserId)),[groups,historyByChat,currentUserId]);
    // Hide old group-message notices when the account no longer has verified access.
    // Keep explicit membership notices (including leave/disband confirmations).
    const visibleNotices=noticeRows.filter(n=>!n.chatId?.startsWith('room:')||n.kind==='group-membership'||verifiedGroups.some(g=>sameGroupName(roomChatId(g.id),n.chatId!)));
    const noticeCount=visibleNotices.filter(n=>!n.read).length;
    // Only real direct conversations or explicitly saved contacts are listed.
    // Opening a search result alone does not create a conversation in the sidebar.
    const personalContacts=useMemo(()=>personalContactEntries(friends,messages,currentUserId,savedContacts),[friends,messages,currentUserId,savedContacts]);
    const chats = useMemo(() => [
        ...personalContacts.map(contact=>mapContactToChat(contact,'people')),
        ...verifiedGroups.map(contact=>({...mapContactToChat(contact,'group'),displayName:contact.name})),
    ],[personalContacts,verifiedGroups]);

    const refreshUserList = useCallback(():Promise<UserListItem[]|null> => {
        if(!isCurrentSession(session))return Promise.resolve(null);
        if(contactsRefresh.current)return contactsRefresh.current;
        dispatch(setContactsLoading(true));dispatch(setContactsError(null));
        const startRevision=groupRevision.current;
        const task=(async()=>{
            try {
                // Never apply a snapshot taken before a confirmed local mutation.
                // Re-read with a fresh request, rather than share that stale promise.
                const items=await readStableContactList(()=>{
                    lastContactAttempt.current=Date.now();
                    return contactService.getUserList({fresh:true});
                },()=>groupRevision.current,()=>assertCurrentSession(session));
                setGroupSearchNames(items.filter(item=>item.type===1&&!isSoftDisbanded(currentUserId,item.name)).map(item=>item.name));
                const current=store.getState().contacts;
                const known:UserListItem[]=[...current.friends.map(f=>({name:f.id,type:0 as const,actionTime:f.detail??''})),...current.groups.map(g=>({name:g.id,type:1 as const,actionTime:g.detail??''})),...savedContactsRef.current.map(name=>({name,type:0 as const,actionTime:''})),...readRoomHints(currentUserId).map(name=>({name,type:1 as const,actionTime:''}))];
                const hintNames=readRoomHints(currentUserId);
                const candidates=directoryCandidates(items,known,currentUserId).sort((a,b)=>b.type-a.type||Number(hintNames.some(n=>sameGroupName(n,b.name)))-Number(hintNames.some(n=>sameGroupName(n,a.name))));
                // Never publish a raw directory row. Verify each candidate before it enters Redux.
                // Read serially: the teacher API does not attach request IDs to history responses.
                for(const item of candidates){
                    assertCurrentSession(session);
                    const key=activityKey(item), checked=candidateChecks.current.get(key);
                    const unchanged=checked?.activity===item.actionTime;
                    if(item.type===0){
                        const currentFriends=store.getState().contacts.friends;
                        const saved=savedContactsRef.current.some(name=>sameGroupName(name,item.name));
                        let eligible=saved||hasDirectConversation(store.getState().messages.messages,currentUserId,item.name);
                        if(!eligible&&!isHistoryUnsupported('people',item.name)&&!(unchanged&&Date.now()-checked!.at<120_000)){
                            const result=await dispatch(fetchPeopleChatHistory({username:item.name,chatId:item.name,page:1,force:true}));
                            assertCurrentSession(session);
                            eligible=hasDirectConversation(store.getState().messages.messages,currentUserId,item.name);
                            if(result.meta.requestStatus==='fulfilled')candidateChecks.current.set(key,{activity:item.actionTime,at:Date.now(),verified:eligible});
                        }
                        if(eligible){
                            const latest=store.getState().contacts.friends;
                            const existing=latest.find(f=>sameGroupName(f.id,item.name));
                            const contact={...mapUserToContact(item,'friend'),online:existing?.online,onlineCheckedAt:existing?.onlineCheckedAt,recentIncomingAt:existing?.recentIncomingAt};
                            dispatch(setFriends([...latest.filter(f=>!sameGroupName(f.id,item.name)),contact]));
                        } else if(currentFriends.some(f=>sameGroupName(f.id,item.name))&&!hasDirectConversation(store.getState().messages.messages,currentUserId,item.name)&&!savedContactsRef.current.some(name=>sameGroupName(name,item.name))){
                            dispatch(setFriends(store.getState().contacts.friends.filter(f=>!sameGroupName(f.id,item.name))));
                        }
                        continue;
                    }
                    if(isSoftDisbanded(currentUserId,item.name))continue;
                    const mutation=recentMembership.current.get(item.name.trim().toLowerCase());
                    if(mutation&&!mutation.joined&&Date.now()<mutation.until)continue;
                    const knownGroup=store.getState().contacts.groups.find(g=>sameGroupName(g.id,item.name));
                    if(isHistoryUnsupported('room',item.name)||(unchanged&&Date.now()-checked!.at<(checked!.verified?25_000:60_000)))continue;
                    const revision=groupRevision.current, version=roomAccessVersion(item.name);
                    try{
                        const result=await getRoomHistory(item.name,1,{signal:session,scanDisbandHistory:!knownGroup,fallbackOnMalformed:false,fallbackOnTimeout:false});
                        assertCurrentSession(session);
                        if(revision!==groupRevision.current||version!==roomAccessVersion(item.name))continue;
                        const verified=sameGroupName(result.room.name,item.name)&&isVerifiedRoomMember(currentUserId,result.room.user,result.room.owner??result.room.reportedOwner,result.serverConfirmed);
                        candidateChecks.current.set(key,{activity:item.actionTime,at:Date.now(),verified});
                        if(!verified){
                            // An incomplete roster is not a definitive leave, but is not permission
                            // to display the room either. Keep its candidate for a later verified read.
                            roomBuffer.discard(item.name);
                            roomHistoryHints.discard(item.name);
                            if(knownGroup&&result.serverConfirmed){
                                dispatch(invalidateRoomMembership(roomChatId(knownGroup.id)));
                                setSelectedChat(old=>old?.kind==='group'&&sameGroupName(old.name,knownGroup.id)?null:old);
                                setUnreadLedger(old=>markChatRead(old,roomChatId(knownGroup.id)));
                                markConversationNoticesRead(currentUserId,roomChatId(knownGroup.id));
                            }
                            continue;
                        }
                        confirmRoomAccess(result.room.name,session);
                        rememberRoomHint(currentUserId,result.room.name,true);
                        const contact=mapUserToContact({...item,name:result.room.name},'group');
                        if(knownGroup&&knownGroup.id!==contact.id)dispatch(removeGroup(knownGroup.id));
                        dispatch(setGroups([...store.getState().contacts.groups.filter(g=>!sameGroupName(g.id,contact.id)),contact]));
                        dispatch(seedRoomSnapshot({chatId:roomChatId(contact.id),members:result.room.user,owner:result.room.owner??result.room.reportedOwner,messages:result.messages,membersError:result.membersError}));
                        for(const entry of roomBuffer.drain(store.getState().contacts.groups.filter(group=>!roomAccessDenied(group.id)&&!roomAccessUnverified(group.id)).map(group=>group.id),Date.now(),data=>{const group=store.getState().contacts.groups.find(g=>sameGroupName(g.id,data.to));return !!group&&canReceiveGroupMessage(store.getState().messages.historyByChat[roomChatId(group.id)],currentUserId,data.name);})){const group=store.getState().contacts.groups.find(g=>sameGroupName(g.id,entry.message.to));if(group)publishRoomMessage(entry.message,group,entry.receivedAt,true);}
                    }catch(error){
                        assertCurrentSession(session);
                        // A transport failure is not proof of leaving. Never introduce an unknown room.
                        if(roomAccessDenied(item.name))candidateChecks.current.set(key,{activity:item.actionTime,at:Date.now(),verified:false});
                        else if(!knownGroup)candidateChecks.current.set(key,{activity:item.actionTime,at:Date.now(),verified:false});
                        if(!roomAccessDenied(item.name)&&error instanceof Error&&/timeout|hết thời gian|mất kết nối|chưa xác nhận/i.test(error.message))dispatch(setContactsError('Một số nhóm chưa xác minh được. Hệ thống sẽ tự đồng bộ lại.'));
                    }
                }
                const verified=store.getState().contacts;
                const serverGroups=verified.groups.filter(group=>!roomAccessDenied(group.id)&&!roomAccessUnverified(group.id)&&hasVerifiedGroupMembership(store.getState().messages.historyByChat[roomChatId(group.id)],currentUserId));
                const mergedFriends=verified.friends;
                setSelectedChat(previous=>{
                    if(!previous)return previous;
                    const group=previous.kind==='group';
                    const canonical=(group?serverGroups:mergedFriends).find(entry=>sameGroupName(entry.id,previous.name));
                    if(!canonical)return group?null:previous;
                    return previous.id===(group?roomChatId(canonical.id):canonical.id)&&previous.name===canonical.name?previous:mapContactToChat(canonical,group?'group':'people');
                });
                setContactsInitialized(true);
                return candidates.filter(item=>item.type===1?serverGroups.some(g=>sameGroupName(g.id,item.name)):mergedFriends.some(f=>sameGroupName(f.id,item.name))&&(savedContactsRef.current.some(name=>sameGroupName(name,item.name))||hasDirectConversation(store.getState().messages.messages,currentUserId,item.name))).map(item=>item.type===1?{...item,name:canonicalRoomName(item.name)}:item);
            } catch(error) {
                if(isCurrentSession(session))dispatch(setContactsError(error instanceof Error?error.message:'Không tải được danh bạ.'));
                return null;
            } finally {
                if(isCurrentSession(session))dispatch(setContactsLoading(false));
            }
        })();
        contactsRefresh.current=task;
        void task.finally(()=>{if(contactsRefresh.current===task){contactsRefresh.current=null;if(isCurrentSession(session)&&groupRevision.current!==startRevision)window.setTimeout(()=>{if(isCurrentSession(session))requestContactRefresh.current();},CONTACT_LIST_EVENT_MIN_MS);}});
        return task;
    },[dispatch,store,session,roomBuffer,roomHistoryHints,publishRoomMessage,currentUserId]);

    // Membership notices are based solely on verified roster changes, not SEND_CHAT or JOIN echoes.
    useEffect(()=>{
        if(!isCurrentSession(session))return;
        for(const group of groups){
            if(roomAccessDenied(group.id)||roomAccessUnverified(group.id))continue;
            const snapshot=historyByChat[roomChatId(group.id)];
            if(!snapshot)continue;
            const joinedNames=membershipEvents.observe(group.id,currentUserId,snapshot);
            for(const name of joinedNames)
                addMembershipNotice(currentUserId,`${name} được máy chủ xác nhận là thành viên mới trong nhóm “${group.name}”.`,roomChatId(group.id));
            if(joinedNames.length && document.visibilityState==='visible')
                setGroupNotice(`${joinedNames.join(', ')} đã tham gia nhóm “${group.name}”.`);
        }
        const eligible=groups.filter(g=>!roomAccessDenied(g.id)&&!roomAccessUnverified(g.id));
        for(const entry of roomBuffer.drain(eligible.map(g=>g.id),Date.now(),data=>{const group=eligible.find(g=>sameGroupName(g.id,data.to));return !!group&&canReceiveGroupMessage(historyByChat[roomChatId(group.id)],currentUserId,data.name);})){
            const group=eligible.find(g=>sameGroupName(g.id,entry.message.to));if(group)publishRoomMessage(entry.message,group,entry.receivedAt,true);
        }
    },[groups,historyByChat,currentUserId,session,membershipEvents,roomBuffer,publishRoomMessage]);

    // Explicit server denial overrides even a stale positive directory entry.
    useEffect(()=>onRoomAccessDenied((name,message)=>{
        if(!isCurrentSession(session))return;
        roomBuffer.discard(name);
        roomHistoryHints.discard(name);
        membershipEvents.forget(name);
        const matches=store.getState().contacts.groups.filter(g=>sameGroupName(g.id,name));
        if(!matches.length)return;
        groupRevision.current++;
        recentMembership.current.delete(name.trim().toLowerCase());
        // removeGroup atomically drops unauthorized history from Redux; retain only the account-scoped candidate hint for recovery.
        dispatch(removeGroup(name));
        dispatch(clearConversationMessages(roomChatId(name)));
        setUnreadLedger(previous=>markChatRead(previous,roomChatId(name)));
        markConversationNoticesRead(currentUserId,roomChatId(name));
        setSelectedChat(previous=>previous?.kind==='group'&&sameGroupName(previous.name,name)?null:previous);
        const missing=/room not found|room does not exist/i.test(message);
        if(missing){rememberRoomHint(currentUserId,name,false);setGroupSearchNames(previous=>previous.filter(room=>!sameGroupName(room,name)));}
        const notice=missing?`Nhóm “${name}” không còn tồn tại trên máy chủ.`:`Nhóm “${name}”: ${readableGroupError(new Error(message))} Hãy kiểm tra tên gốc và tham gia lại.`;
        setGroupNotice(notice);
        addMembershipNotice(currentUserId,notice,roomChatId(name));
    }),[session,store,dispatch,roomBuffer,roomHistoryHints,currentUserId,membershipEvents]);

    // A durable owner-issued SEND_CHAT marker is an app-level disband, not a server delete.
    useEffect(()=>onSoftDisband(({user,room,owner,requestId,member})=>{
        if(!isCurrentSession(session)||!sameGroupName(user,currentUserId))return;
        const wasKnown=store.getState().contacts.groups.some(g=>sameGroupName(g.id,room));
        groupRevision.current++;
        roomBuffer.discard(room);roomHistoryHints.discard(room);membershipEvents.forget(room);
        recentMembership.current.delete(room.trim().toLowerCase());
        rememberRoomHint(currentUserId,room,false);
        candidateChecks.current.delete(activityKey({type:1,name:room,actionTime:''}));
        dispatch(removeGroup(room));dispatch(clearConversationMessages(roomChatId(room)));
        setGroupSearchNames(old=>old.filter(name=>!sameGroupName(name,room)));
        setSelectedChat(old=>old?.kind==='group'&&sameGroupName(old.name,room)?null:old);
        setUnreadLedger(old=>markChatRead(old,roomChatId(room)));
        markConversationNoticesRead(currentUserId,roomChatId(room));
        if(member||wasKnown){
            const title=`Trưởng nhóm ${owner} đã giải tán nhóm “${room}” trong LyraChat.`;
            addNotice(currentUserId,{id:`disband:${roomChatId(room).toLowerCase()}:${requestId}`,kind:'group-membership',title,chatId:roomChatId(room)});
            setGroupNotice(title);
        }
    }),[currentUserId,session,store,dispatch,roomBuffer,roomHistoryHints,membershipEvents]);

    // This is a backend-only event. Re-read the authoritative room before
    // removing it, so a stale/duplicate notification cannot delete a live room.
    useEffect(()=>websocketService.on('GROUP_DISBANDED',frame=>{
        if(!disbandEvent||!isCurrentSession(session)||!websocketService.isAuthenticated())return;
        const name=parseDisbandNotice(frame);
        if(!name||!store.getState().contacts.groups.some(g=>sameGroupName(g.id,name)))return;
        void getRoomHistory(name,1,{signal:session,fallbackOnMalformed:false,fallbackOnTimeout:false}).catch(()=>{
            // Explicit server denial is already handled by onRoomAccessDenied;
            // transport failure alone never proves deletion.
        });
    }),[disbandEvent,session,store]);

    // A visible workspace follows server-side list changes even without reconnecting.
    // All entry points share the same refresh promise; unknown-room events are throttled.
    useEffect(()=>{
        const refresh=()=>{
            if(!isCurrentSession(session)||!websocketService.isAuthenticated()||!navigator.onLine||document.visibilityState!=='visible')return;
            if(Date.now()-lastContactAttempt.current<CONTACT_LIST_EVENT_MIN_MS)return;
            void refreshUserList();
        };
        requestContactRefresh.current=refresh;
        const timer=window.setInterval(refresh,CONTACT_LIST_REFRESH_MS);
        window.addEventListener('focus',refresh);
        document.addEventListener('visibilitychange',refresh);
        return ()=>{
            requestContactRefresh.current=()=>{};
            window.clearInterval(timer);
            window.removeEventListener('focus',refresh);
            document.removeEventListener('visibilitychange',refresh);
        };
    },[refreshUserList,session]);

    // Refresh on entering the directory/group view, without waiting for the timer.
    useEffect(()=>{
        if(activeSection==='Nhóm'||activeSection==='Danh bạ')requestContactRefresh.current();
    },[activeSection]);

    // After LOGIN/RE_LOGIN refresh membership, then catch up the open chat and changed/cached chats.
    // Sequential dispatch avoids flooding an API with no request IDs.
    useEffect(()=>{
        if(connectionStatus!=='CONNECTED')return;
        const socket=websocketService.getSocket();
        if(!socket)return;
        let cancelled=false;
        const active=()=>!cancelled&&isCurrentSession(session)&&websocketService.getSocket()===socket;
        const synchronize=async()=>{
            const items=await refreshUserList();
            if(!items||!active())return;
            const before=lastActivitySnapshot.current;
            const plan=reconnectHistoryPlan(items,before,Object.keys(store.getState().messages.historyByChat),selectedForSync.current);
            const snapshot=new Map(items.map(item=>[activityKey(item),item.actionTime]));
            // Preserve previous actionTime on failed or skipped sync so the next reconnect retries.
            lastActivitySnapshot.current=new Map(before ?? []);
            for(const target of plan) {
                if(!active())return;
                if(isHistoryUnsupported(target.kind,target.username))continue;
                const args={username:target.username,chatId:target.chatId,page:1,force:true};
                const cached=store.getState().messages.messages.filter(m=>m.chatId===target.chatId&&!/^(live|ack|local):/.test(m.id));
                const known=new Set(cached.map(m=>m.id));
                // Backfill until an existing server row is reached. Bound each reconnect to ten pages per chat.
                let ok=false;
                let failed=false;
                for(let page=1;page<=10&&active();page++) {
                    const result=await dispatch(target.kind==='room'?fetchRoomChatHistory({...args,page}):fetchPeopleChatHistory({...args,page}));
                    if(!active())return;
                    if(result.meta.requestStatus!=='fulfilled'){failed=!('condition' in result.meta && result.meta.condition);break;}
                    const rows=(result.payload as {messages:{id:string}[]}).messages;
                    if(rows.length<50||known.size===0||rows.some(row=>known.has(row.id))) {ok=true;break;}
                }
                const key=activityKey({type:target.kind==='room'?1:0,name:target.username,actionTime:''});
                if(ok){
                    if(snapshot.has(key))lastActivitySnapshot.current?.set(key,snapshot.get(key)!);
                    setHistorySyncWarnings(old=>{if(!old[target.chatId])return old;const next={...old};delete next[target.chatId];return next;});
                }
                // Avoid a reconnect cascade if the uncorrelated response channel timed out.
                if(failed)return;
                if(!ok && known.size>0 && active())setHistorySyncWarnings(old=>({...old,[target.chatId]:"Lần đồng bộ lại chưa nối được với lịch sử đã có trong giới hạn 10 trang. Bạn có thể tải thêm tin cũ nếu cần."}));
            }
        };
        void synchronize().catch(()=>{if(active())console.warn("[LyraChat] Đồng bộ lịch sử khi kết nối lại bị gián đoạn.");});
        return ()=>{cancelled=true;};
    },[connectionStatus,refreshUserList,dispatch,session,store]);

    // Tìm tin nhắn mới nhất và lọc theo tên cuộc trò chuyện
    // Sắp xếp theo hoạt động mới nhất và không để các gói reaction nội bộ
    // chiếm dòng xem trước hội thoại. Tính unread độc lập với từ khóa tìm kiếm.
    const presentedChats = useMemo(() => {
        const latestByChat = new Map<string, typeof messages[number]>();
        for (const message of messages) {
            if (!afterClear(parseChatTime(message.createdAt),custom[message.chatId]?.clearedAt) || !isUserMessage(message) || message.id.startsWith('unverified:backup:') || isHidden(message,messagePreferences)) continue;
            const key = message.chatId;
            const previous = latestByChat.get(key);
            if (!previous || parseChatTime(message.orderAt ?? message.createdAt) >=
                parseChatTime(previous.orderAt ?? previous.createdAt)) latestByChat.set(key, message);
        }
        return chats.map(chat => {
            const allowed=chat.kind!=='group'||(!roomAccessDenied(chat.name)&&!roomAccessUnverified(chat.name)&&verifiedGroupNames(historyByChat[chat.id]).some(n=>sameGroupName(n,currentUserId)));
            const latestMessage = allowed?latestByChat.get(chat.id):undefined;
            const preview = latestMessage ? mediaMessagePreview(visibleMessageContent(latestMessage.content)) : '';
            const history = historyByChat[chat.id];
            return {
                ...chat,
                displayName:chat.name,
                localAlias:custom[chat.id]?.nickname || (chat.kind==='group'?groupDisplayName(groupAliases,chat.name):undefined),
                unreadCount: allowed?getChatUnread(unreadLedger, chat.id):0,
                manuallyUnread: allowed&&isManuallyUnread(unreadLedger,chat.id),
                lastMessage: !allowed?"Đang xác minh quyền thành viên":latestMessage ? `${latestMessage.senderId.toLowerCase() === currentUserId.toLowerCase() ? "Bạn: " : ""}${preview}` : history?.error ? "Không tải được tin nhắn" : history?.loadedPages.includes(1) ? "Chưa có tin nhắn" : history?.loading ? "Đang tải tin nhắn…" : "Chưa tải tin nhắn",
                time: latestMessage ? formatChatTime(latestMessage.createdAt) : (chat.actionTime&&Number.isFinite(parseChatTime(chat.actionTime))?formatChatTime(chat.actionTime):''),
                lastActivity: Math.max((latestMessage?parseChatTime(latestMessage.orderAt??latestMessage.createdAt):0)||0,parseChatTime(chat.actionTime??'')||0),
            };
        }).filter(c=>!custom[c.id]?.clearedAt||latestByChat.has(c.id)).sort((a,b) => Number(!!custom[b.id]?.pinned)-Number(!!custom[a.id]?.pinned)||b.lastActivity - a.lastActivity);
    }, [chats, messages, currentUserId, unreadLedger,messagePreferences,historyByChat,custom,groupAliases]);

    const filteredChats = useMemo(() => presentedChats.filter(chat =>
        !archivedIds.includes(chat.id) && [chat.name,chat.displayName??chat.name].some(name=>name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))), [presentedChats, query, archivedIds]);


    const unreadTotal = getTotalUnreadForChats(unreadLedger, chats.map(chat => chat.id));
    const openConversation = (chat: Chat, keepFavorite = false) => {
        setPresenceError(null);
        setSelectedChat(chat);
        setNotificationsOpen(false);
        setSettingsOpen(false);
        if (!keepFavorite && activeSection !== 'Tin nhắn' && !(activeSection === 'Nhóm' && chat.kind === 'group')) setActiveSection('Tin nhắn');
    };
    const currentChat = useMemo(() => {
        if (!selectedChat) return selectedChat;
        if(selectedChat.kind==='group'&&!verifiedGroups.some(g=>sameGroupName(g.id,selectedChat.name)))return null;
        if(selectedChat.kind==='group')return {...selectedChat,displayName:selectedChat.name,localAlias:custom[selectedChat.id]?.nickname||groupDisplayName(groupAliases,selectedChat.name)};
        const friend = friends.find(item => item.id.toLowerCase() === selectedChat.id.toLowerCase());
        return {...selectedChat, displayName:friend?.name??selectedChat.name, localAlias:custom[selectedChat.id]?.nickname, online: friend?.online, recentIncomingAt:friend?.recentIncomingAt};
    }, [selectedChat, friends, verifiedGroups, groupAliases, custom]);

    const handleLogout = async () => {
        if (logoutBusy || !isCurrentSession(session)) return;
        setLogoutBusy(true);
        try {
            const result = await logoutCurrentSession();
            if (!result.backendConfirmed) {
                console.warn(`Đã đăng xuất cục bộ; backend chưa xác nhận (${result.reason}).`);
            }
        } finally {
            // signed-out connection event atomically clears Redux; an old logout
            // completion must not clear a newer login.
            setLogoutBusy(false);
        }
    };

    // Xóa dữ liệu nhóm trên giao diện CHỈ sau khi OUT_ROOM được máy chủ xác nhận.
    const onGroupLeft = (roomName: string, disbanded=false) => {
        if (!isCurrentSession(session)) return;
        groupRevision.current++;
        roomBuffer.discard(roomName);
        roomHistoryHints.discard(roomName);
        membershipEvents.forget(roomName);
        rememberMembership(recentMembership.current,makeGroupContact({name:roomName}),false);
        rememberRoomHint(currentUserId,roomName,false);
        candidateChecks.current.delete(activityKey({type:1,name:roomName,actionTime:''}));
        dispatch(removeGroup(roomName));
        if(disbanded){rejectRoomAccess(roomName,'Room not found',session);setGroupSearchNames(previous=>previous.filter(name=>!sameGroupName(name,roomName)));}
        dispatch(clearConversationMessages(roomChatId(roomName)));
        setUnreadLedger(previous => markChatRead(previous, roomChatId(roomName)));
        markConversationNoticesRead(currentUserId,roomChatId(roomName));
        setSelectedChat(previous => previous?.kind === 'group' && sameGroupName(previous.name, roomName) ? null : previous);
        const notice=disbanded?`Đã giải tán nhóm “${roomName}” trên máy chủ.`:`Bạn đã rời nhóm “${roomName}”.`;
        setGroupNotice(notice);
        addMembershipNotice(currentUserId,notice);
        void refreshUserList();
    };

    const leaveGroupFromDashboard = async (roomName: string) => {
        assertCurrentSession(session);
        // Re-read ownership before any leave, including the group dashboard.
        const result=await getRoomHistory(roomName,1,{fallbackOnMalformed:false,fallbackOnTimeout:false});
        assertCurrentSession(session);
        if(!isVerifiedRoomMember(currentUserId,result.room.user,result.room.reportedOwner,result.serverConfirmed))throw new Error("Chưa xác minh được bạn là thành viên nhóm.");
        assertGroupCanLeave(currentUserId,result.room.owner??result.room.reportedOwner);
        await leaveRoom(roomName);
        assertCurrentSession(session);
        onGroupLeft(roomName);
    };

    const disbandGroupFromDashboard = async (roomName:string) => {
        assertCurrentSession(session);
        if(disbandEvent){
            await disbandRoom(roomName,disbandEvent);
            assertCurrentSession(session);
            onGroupLeft(roomName,true);
        }else{
            await softDisbandRoom(roomName);
            assertCurrentSession(session);
        }
    };

    const openGroup = (group: ContactEntry) => {
        const chat = mapContactToChat(group, 'group');
        setSelectedChat(chat);
        setNotificationsOpen(false);
        setSettingsOpen(false);
        setQuery('');
        setActiveSection('Nhóm');
    };

    const openCompose = (mode: "people" | "group" | "join" = "people", saveContact=false) => {
        saveContactOnCompose.current=saveContact;
        setComposeMode(mode);
        setComposeValue("");
        setComposeError("");
        setComposeOpen(true);
    };

    const handleComposeSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const value = composeValue.trim();
        if (!isCurrentSession(session) || composeInFlight.current) return;
        if(!value){setComposeError(composeMode==='people'?'Vui lòng nhập tên tài khoản.':composeValue.length?'Vui lòng nhập tên nhóm không chỉ chứa khoảng trắng.':'Vui lòng nhập tên nhóm.');return;}
        composeInFlight.current=true;
        setComposeBusy(true);
        setComposeError("");
        try {
            if (composeMode === "group" || composeMode === "join") {
                // The group is added only after CREATE_ROOM / JOIN_ROOM success from Backend.
                const roomName = composeMode === "join" ? resolveRoomJoinInput(value) : value;
                // A directory listing is not membership. Only skip JOIN after a fresh roster confirms this account.
                const existing = composeMode === "join" ? (store.getState().contacts.groups.find(g=>sameGroupName(g.id,roomName))??readRoomHints(currentUserId).filter(n=>sameGroupName(n,roomName)).map(name=>({name}))[0]) : undefined;
                const created=await performVerifiedRoomMembership(composeMode,roomName,session,existing?.name);
                assertCurrentSession(session);
                const contact = makeGroupContact(created);
                groupRevision.current++;
                rememberMembership(recentMembership.current,contact,true);
                rememberRoomHint(currentUserId,contact.id,true);
                candidateChecks.current.delete(activityKey({type:1,name:contact.id,actionTime:''}));
                // Use the canonical server name and fresh verified snapshot, not cached history.
                for(const old of store.getState().contacts.groups.filter(g=>sameGroupName(g.id,contact.id))) {
                    if(old.id!==contact.id){dispatch(clearConversationMessages(roomChatId(old.id)));dispatch(removeGroup(old.id));}
                }
                dispatch(addGroup(contact));
                const snapshot=parseRoomHistoryResponse({event:'CHAT_PEOPLE_GET_MES',status:'success',data:{...created,own:created.owner}},created.name);
                if(snapshot?.status==='success')dispatch(seedRoomSnapshot({chatId:roomChatId(created.name),members:created.membersError?undefined:created.user,owner:created.owner,messages:snapshot.messages,membersError:created.membersError}));
                for(const entry of roomBuffer.drain(store.getState().contacts.groups.filter(group=>!roomAccessDenied(group.id)&&!roomAccessUnverified(group.id)).map(group=>group.id),Date.now(),data=>{const group=store.getState().contacts.groups.find(g=>sameGroupName(g.id,data.to));return !!group&&canReceiveGroupMessage(store.getState().messages.historyByChat[roomChatId(group.id)],currentUserId,data.name);})) {
                    const group=store.getState().contacts.groups.find(g=>sameGroupName(g.id,entry.message.to));
                    if(group)publishRoomMessage(entry.message,group,entry.receivedAt,true);
                }
                openGroup(contact);
                void refreshUserList();
                const title=composeMode === 'group'
                    ? `Đã tạo nhóm “${created.name}” thành công (server đã xác minh).`
                    : created.alreadyMember ? `Bạn đã là thành viên nhóm “${created.name}”. Không tham gia lại.` : `Đã tham gia nhóm “${created.name}” thành công (server đã xác minh).`;
                setGroupNotice(title);
                if(!created.alreadyMember)addMembershipNotice(currentUserId,title,roomChatId(created.name));
            } else {
                await handleSearchUser(value,saveContactOnCompose.current);
            }
            setComposeOpen(false);
            setComposeValue("");
        } catch (error) {
            setComposeError(readableGroupError(error));
        } finally { composeInFlight.current=false;setComposeBusy(false); }
    };

    const handleSearchUser = async (username: string, saveContact=false) => {
        const user = username.trim();

        if (!isCurrentSession(session) || !user || searchingUser) return;

        if (user.toLowerCase() === currentUserId.toLowerCase()) {
            alert("Bạn không thể tìm chính mình.");
            return;
        }

        setSearchingUser(true);

        try {
            const exists = await userService.checkUserExist(user);
            assertCurrentSession(session);

            if (!exists) {
                alert("Không tìm thấy tài khoản.");
                return;
            }

            let online: boolean | undefined;
            try {
                online = await userService.checkUserOnline(user);
            } catch {
                // Không tự gán offline nếu API không trả lời.
                online = undefined;
            }

            assertCurrentSession(session);
            const chat: Chat = {
                id: user,
                name: user,
                avatar: user.slice(0, 2).toUpperCase(),
                avatarColor: "#46978a",
                lastMessage: "",
                time: "",
                online,
                kind: "people",
            };

            const newContact: ContactEntry = {
                id: user,
                name: user,
                initials: user.slice(0, 2).toUpperCase(),
                color: "#989bff",
                detail: "",
                online,
                onlineCheckedAt: online === undefined ? undefined : Date.now(),
            };

            if(saveContact&&!savedContactsRef.current.some(name=>sameGroupName(name,user))){
                const next=[...savedContactsRef.current,user];savedContactsRef.current=next;setSavedContacts(next);saveSavedContacts(currentUserId,next);
            }
            // Không thêm trùng tài khoản.
            const latestFriends=store.getState().contacts.friends;
            const alreadyExists = latestFriends.some(
                friend => friend.name.toLowerCase() === user.toLowerCase()
            );

            if (!alreadyExists) {
                dispatch(setFriends([...latestFriends, newContact]));
            }

            // Mở cuộc trò chuyện và xóa badge ngay, kể cả khi chọn từ tìm kiếm.
            setSelectedChat(chat);
            setNotificationsOpen(false);
            setSettingsOpen(false);
            setActiveSection("Tin nhắn");
            setQuery("");

        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : "Không thể tìm kiếm người dùng."
            );
        } finally {
            setSearchingUser(false);
        }
    };

    const refreshChats = async () => {
        // Chỉ làm mới cuộc trò chuyện đang xem. Không đưa tất cả bạn bè
        // vào hàng đợi lịch sử trên cùng một WebSocket.
        await refreshUserList();
        if (!isCurrentSession(session) || !selectedChat) return;
        if (selectedChat.kind === 'people') {
            await dispatch(fetchPeopleChatHistory({
                username: selectedChat.name, chatId: selectedChat.id, page: 1, force: true,
            }));
        } else {
            await dispatch(fetchRoomChatHistory({username:selectedChat.name,chatId:selectedChat.id,page:1,force:true}));
        }
    };

    const exportHistory = () => {
        if (!isCurrentSession(session)) return;
        const data = {format: "lyrachat-local-history-v1", exportedAt: new Date().toISOString(), userId: currentUserId, messages: store.getState().messages.messages};
        const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
        if(blob.size>MAX_CHAT_BACKUP_BYTES){alert('Bản sao vượt 8 MiB, không thể nhập lại bằng phiên bản này.');return;}
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `lyrachat-${currentUserId}-history.json`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const importHistory = async (file: File | undefined) => {
        if (!file) return;
        try {
            if(file.size>MAX_CHAT_BACKUP_BYTES)throw new Error('Tệp sao lưu vượt 8 MiB.');
            const text=await file.text();assertCurrentSession(session);
            const contacts=store.getState().contacts;
            const allowed=[...contacts.friends.map(f=>f.id),...contacts.groups.map(g=>roomChatId(g.id))];
            const backup=parseChatBackup(text,currentUserId,allowed);
            dispatch(importLocalMessages(backup));
            alert(`Đã đọc ${backup.length} bản ghi hợp lệ. Bản sao chỉ hiển thị cục bộ, không xác nhận máy chủ; ID đã có sẽ không nhập lại.`);
        } catch(error) { alert(error instanceof Error ? error.message : "Không đọc được tệp sao lưu."); }
    };

    return (
        <main style={{"--user-accent":preferences.accent} as React.CSSProperties} data-font={preferences.font} data-language={preferences.language} className={`app-shell lyra-workspace ${preferences.collapsed?"user-sidebar-collapsed":""} ${selectedChat ? "lyra-chat-selected" : ""} ${activeSection === "Tin nhắn" ? "lyra-messages-view" : ""} ${theme === "dark" ? "theme-dark" : ""} ${activeSection === "Danh bạ" ? "contacts-view" : ""} ${activeSection === "Yêu thích" ? "lyra-favorites-view lyra-messages-view" : ""} ${activeSection === "Thư mục" ? "lyra-folders-view" : ""}`}>
            <CallOverlay key={currentUserId} username={currentUserId}/>
            <GroupCallOverlay key={"group-"+currentUserId} username={currentUserId}/>
            <Sidebar notificationCount={noticeCount} unreadCount={unreadTotal} activeSection={notificationsOpen ? "Thông báo" : activeSection} onSectionChange={(section) => {if(section === "Thông báo"){setNotificationsOpen(true);return;}setNotificationsOpen(false);setSettingsOpen(false);setActiveSection(section); if(section !== "Cài đặt")setSelectedChat(null);}} settingsOpen={settingsOpen}
                     onSettingsToggle={() => {setNotificationsOpen(false);setSettingsOpen(true);setActiveSection("Cài đặt");}} onLogout={handleLogout}/>

            {notificationsOpen ? <NotificationPage key={currentUserId} user={currentUserId} rows={visibleNotices} onOpen={n=>{const c=chats.find(x=>x.id===n.chatId);if(c)openConversation(c);}}/> : activeSection === "Lưu trữ" ? <ArchivePage chats={presentedChats} archivedIds={archivedIds} onToggle={toggleArchive} onOpen={c=>openConversation(c)} onDelete={deleteChat}/>  : activeSection === "Cài đặt" ? <SettingsDialog theme={theme} onThemeChange={value=>saveUserPreferences(currentUserId,{...preferences,theme:value})} onLogout={handleLogout} onClose={() => {setSettingsOpen(false);setActiveSection("Tin nhắn");}} /> : activeSection === "Thư mục" ? <FolderDirectory key={currentUserId} userId={currentUserId} chats={presentedChats} onOpen={chat=>openConversation(chat)}/> : activeSection === "Danh bạ" ? <ContactDirectory
                onRefresh={() => { void refreshUserList(); }}
                onCreateRoom={() => openCompose("group")}
                onJoinRoom={() => openCompose("join")}
                onOpenGroup={openGroup}
                currentUserId={currentUserId}
                onAddFriend={() => openCompose("people",true)}
                personalContacts={personalContacts}
                savedContactNames={savedContacts}
                onOpenFriend={entry => openConversation(mapContactToChat(entry, "people"))}
            /> : <>
                {activeSection === "Cuộc gọi" ? <CallDirectory friends={friends} username={currentUserId}/> : activeSection === "Yêu thích" ? <FavoriteDirectory chats={presentedChats.filter(c=>pinnedIds.includes(c.id))} selectedId={selectedChat?.id} onSelect={chat=>openConversation(chat,true)} onRemove={id=>{toggleFavorite(id);if(selectedChat?.id===id)setSelectedChat(null);}}/> : <ChatList
                    chats={activeSection === "Nhóm" ? filteredChats.filter(chat => chat.kind === "group") : activeSection === "Yêu thích" ? filteredChats.filter(chat => pinnedIds.includes(chat.id)) : activeSection === "Cuộc gọi" ? [] : filteredChats}
                    custom={custom} onCustomize={changeCustom} onUnread={markUnread} onRead={id=>{setUnreadLedger(old=>markChatRead(old,id));markConversationNoticesRead(currentUserId,id);}} onDelete={deleteChat} onArchive={toggleArchive}
                    selectedId={selectedChat?.id}
                    onSelect={chat=>openConversation(chat)}
                    query={query}
                    onQueryChange={setQuery}
                    onSearchUser={handleSearchUser}
                    searchingUser={searchingUser}
                    groupSearchNames={groupSearchNames}
                    onJoinSearch={name=>{openCompose('join');setComposeValue(name);}}
                    onRefresh={()=>{void refreshUserList();}}
                    listLoading={contactsLoading}
                    listError={contactsError}
                    groupMode={activeSection === 'Nhóm'}
                    groupRole={chat=>roomAccessDenied(chat.name)||roomAccessUnverified(chat.name)?'unknown':verifiedGroupRole(historyByChat[chat.id],currentUserId)}
                    groupFilter={groupFilter} onGroupFilterChange={filter=>{setGroupFilter(filter);setSelectedChat(null);}}
                    onCompose={() => openCompose(activeSection === "Nhóm" ? "group" : "people")}
                />}
                <section className="conversation-panel" aria-label="Nội dung cuộc trò chuyện">
                    {activeSection === "Cuộc gọi" ? <div className="lyra-call-empty"><span className="lyra-section-art"><i className="bi bi-telephone-fill"/></span><h2>Cuộc gọi của bạn</h2><p>Chọn người liên hệ hoặc gọi lại từ lịch sử bên trái.</p><div className="lyra-section-actions"><button className="directory-primary" onClick={()=>{const to=window.prompt("Tên tài khoản cần gọi");if(to?.trim())requestCall(to.trim(),"voice");}}><i className="bi bi-telephone"/> Gọi thoại mới</button><button className="directory-filter" onClick={()=>{const to=window.prompt("Tên tài khoản cần gọi");if(to?.trim())requestCall(to.trim(),"video");}}><i className="bi bi-camera-video"/> Gọi video mới</button></div></div>
                        : activeSection === "Nhóm" && !currentChat ? <GroupDashboard
                            groups={verifiedGroups}
                            groupFilter={groupFilter} onGroupFilterChange={setGroupFilter}
                            canDisband={true} onDisband={disbandGroupFromDashboard}
                            groupAliases={groupAliases}
                            currentUserId={currentUserId}
                            historyByChat={historyByChat}
                            onCheckRole={(name)=>{void dispatch(fetchRoomChatHistory({username:name,chatId:roomChatId(name),page:1,force:true}));}}
                            loading={contactsLoading}
                            error={contactsError}
                            onCreate={() => openCompose('group')}
                            onJoin={() => openCompose('join')}
                            onOpen={openGroup}
                            onRefresh={() => { void refreshUserList(); }}
                            onLeave={leaveGroupFromDashboard}
                        />
                            : activeSection === "Yêu thích" && !selectedChat ? <div className="folder-empty"><span className="lyra-section-art"><i className="bi bi-star"/></span><h2>{pinnedIds.length ? "Chọn cuộc trò chuyện" : "Chưa có cuộc trò chuyện yêu thích"}</h2><p>Đánh dấu sao các cuộc trò chuyện quan trọng để truy cập nhanh.</p><button className="folder-primary" onClick={()=>setActiveSection("Tin nhắn")}>Mở tin nhắn</button></div>
                                : <>

                                    <ChatWindow key={`${currentUserId}:${currentChat?.id ?? 'empty'}`} chat={currentChat} currentUserId={currentUserId} messagePreferences={messagePreferences} onMessagePreferences={changeMessagePreferences} onMessageSent={refreshUserList}
                                                customization={currentChat?custom[currentChat.id]:undefined} onCustomize={patch=>{if(currentChat)changeCustom(currentChat.id,patch);}} onDelete={()=>{if(currentChat)deleteChat(currentChat.id);}} onUnread={()=>{if(currentChat)markUnread(currentChat.id);}}
                                                favoriteMode={activeSection === "Yêu thích"} isFavorite={!!currentChat && pinnedIds.includes(currentChat.id)} onToggleFavorite={()=>{if(currentChat){toggleFavorite(currentChat.id);if(activeSection==="Yêu thích")setSelectedChat(null);}}}
                                                historySyncWarning={currentChat?historySyncWarnings[currentChat.id]:undefined}
                                                onDismissHistorySyncWarning={()=>{if(currentChat)setHistorySyncWarnings(old=>{const next={...old};delete next[currentChat.id];return next;});}}
                                                presenceError={presenceError} presenceChecking={presenceChecking}
                                                onCheckPresence={checkSelectedPresence}
                                                onOpenApiLog={() => {setApiLogs([...apiLogBuffer.current]);setApiLogOpen(true);}}
                                                onLeaveRoom={leaveGroupFromDashboard}
                                                canDisband={true} onDisbandRoom={disbandGroupFromDashboard}
                                                onRenameGroup={renameLocalGroup}
                                                unreadCount={noticeCount} onOpenNotifications={() => setNotificationsOpen(true)}
                                                onBack={() => setSelectedChat(null)} onCompose={() => openCompose("people")} onOpenSettings={() => {setSettingsOpen(true);setActiveSection("Cài đặt");}}/>
                                </>}
                    <div className="lyra-status-dock">
                        <span className={`api-state ${connectionStatus === "CONNECTED" ? "connected" : ""}`}><i className="bi bi-wifi"/> {authConnectionState === "offline" ? "Tạm mất kết nối — phiên đăng nhập vẫn được giữ" : authConnectionState === "reconnecting" ? "Đang khôi phục kết nối..." : connectionStatus === "CONNECTED" ? "Đã kết nối API" : connectionStatus === "CONNECTING" ? "Đang kết nối" : "Mất kết nối API"}</span>
                        <button onClick={() => void refreshChats()}><i className="bi bi-arrow-repeat"/> Làm mới hội thoại</button>
                        <button onClick={exportHistory}><i className="bi bi-download"/> Sao lưu lịch sử</button>
                        <label className="dock-upload"><i className="bi bi-upload"/> Nhập lịch sử<input type="file" accept=".json,application/json" onChange={(event) => {void importHistory(event.target.files?.[0]); event.target.value = "";}}/></label>
                        <button onClick={() => {setApiLogs([...apiLogBuffer.current]);setApiLogOpen(true);}}><i className="bi bi-file-earmark-text"/> Nhật ký API</button>
                    </div>
                </section>
            </>}
            {groupNotice && <div className="lyra-group-notification lyra-group-toast" role="status" aria-live="polite">
                <i className="bi bi-bell-fill" aria-hidden="true"/><span>{groupNotice}</span>
                <button type="button" aria-label="Đóng thông báo nhóm" onClick={() => setGroupNotice('')}>×</button>
            </div>}
            {composeOpen && <div className="lyra-modal-backdrop" onMouseDown={(e) => {if (e.target === e.currentTarget && !composeBusy) setComposeOpen(false);}}>
                <form className="lyra-modal" noValidate onSubmit={event => {void handleComposeSubmit(event);}}>
                    <h2>{composeMode === "group" ? "Tạo nhóm mới" : composeMode === "join" ? "Tham gia nhóm" : saveContactOnCompose.current ? "Lưu liên hệ vào danh bạ" : "Tạo cuộc trò chuyện"}</h2>
                    <div className="lyra-compose-tabs" role="group" aria-label="Loại cuộc trò chuyện">
                        <button type="button" className={composeMode === "people" ? "is-active" : ""} aria-pressed={composeMode === "people"} disabled={composeBusy} onClick={() => { setComposeMode("people"); setComposeValue(""); setComposeError(""); }}>Cá nhân</button>
                        <button type="button" className={composeMode === "group" ? "is-active" : ""} aria-pressed={composeMode === "group"} disabled={composeBusy} onClick={() => { setComposeMode("group"); setComposeValue(""); setComposeError(""); }}>Tạo nhóm</button>
                        <button type="button" className={composeMode === "join" ? "is-active" : ""} aria-pressed={composeMode === "join"} disabled={composeBusy} onClick={() => { setComposeMode("join"); setComposeValue(""); setComposeError(""); }}>Tham gia nhóm</button>
                    </div>
                    <p>{composeMode === "group" ? `Tên nhóm dài tối đa ${MAX_ROOM_NAME_LENGTH} ký tự; có thể dùng chữ tiếng Việt, số, khoảng trắng và dấu câu. Không để trống/chỉ có khoảng trắng, không dùng ký tự điều khiển hoặc xuống dòng. Khoảng trắng đầu/cuối sẽ được tự động loại bỏ. Người tạo được ghi nhận là trưởng nhóm theo thông tin máy chủ.` : composeMode === "join" ? "Nhập mã mời, liên kết mời hoặc tên nhóm. Chỉ tham gia khi máy chủ xác nhận JOIN_ROOM." : "Nhập username đã tồn tại trên máy chủ để bắt đầu trò chuyện cá nhân."}</p>
                    <input autoFocus aria-label={composeMode === "join" ? "Mã mời, liên kết hoặc tên nhóm" : composeMode === "group" ? "Tên nhóm" : "Username"} value={composeValue} onChange={event => {setComposeValue(event.target.value);setComposeError('');}} placeholder={composeMode === "join" ? "Dán mã hoặc link mời" : composeMode === "group" ? "Ví dụ: Nhóm học tập" : "Username"} maxLength={composeMode === "join" ? 2048 : composeMode === "group" ? MAX_ROOM_NAME_LENGTH * 2 : undefined} disabled={composeBusy}/>
                    {composeMode === "group" && <small className="lyra-compose-name-count">{Array.from(composeValue.trim()).length}/{MAX_ROOM_NAME_LENGTH} ký tự</small>}
                    {composeBusy && composeMode === "group" && <p role="status" aria-live="polite">Đang gửi CREATE_ROOM và chờ máy chủ xác nhận...</p>}
                    {composeMode==="join"&&joinPreview&&<p>Nhóm sẽ tham gia: <strong>{joinPreview}</strong></p>}
                    {composeError && <p role="alert" className="login-error">{composeError}</p>}
                    <div className="lyra-modal-actions"><button type="button" disabled={composeBusy} onClick={() => setComposeOpen(false)}>Hủy</button><button type="submit" disabled={composeBusy}>{composeBusy ? composeMode === "group" ? "Đang chờ CREATE_ROOM..." : "Đang chờ máy chủ..." : composeMode === "group" ? "Tạo nhóm" : composeMode === "join" ? "Tham gia" : "Bắt đầu trò chuyện"}</button></div>
                </form>
            </div>}
            {apiLogOpen && <div className="lyra-modal-backdrop" onMouseDown={e => {if (e.target === e.currentTarget) setApiLogOpen(false);}}><div className="lyra-modal lyra-log-modal"><h2>Nhật ký API WebSocket</h2><p>Hiển thị sự kiện, trạng thái, thời gian và mã chẩn đoán; không hiển thị mật khẩu, mã phiên hoặc nội dung tin nhắn.</p><div className="lyra-log-list">{apiLogs.length ? [...apiLogs].reverse().map((entry, index) => <div key={index}><time>{entry.at}</time><strong>{entry.direction}</strong><span>{entry.event}</span><small>{entry.status}{entry.detail ? ` ${entry.detail}` : ''}</small></div>) : <p>Chưa có sự kiện mới kể từ khi mở ứng dụng.</p>}</div><div className="lyra-modal-actions"><button type="button" onClick={() => {apiLogBuffer.current=[];setApiLogs([]);}}>Xóa nhật ký</button><button type="button" onClick={() => setApiLogOpen(false)}>Đóng</button></div></div></div>}
        </main>
    );
}

function ProtectedChatRoute() {
    const location = useLocation();
    const { isAuthenticated, userId } = useSelector((state: RootState) => state.auth);

    return isAuthenticated && userId ? (
        <ChatWorkspace key={userId} currentUserId={userId} />) : (<Navigate to={`/login${location.search}`} replace />);
}

function AppRoutes() {
    const location = useLocation();
    const dispatch = useDispatch<AppDispatch>();
    const navigate = useNavigate();

    const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);

    const handleLogin = (userId: string) => {
        dispatch(setCredentials({ userId }));
        navigate(`/chat${location.search}`, { replace: true });
    };

    return (
        <Routes>
            <Route path="/" element={<Navigate to={isAuthenticated ? "/chat" : "/login"} replace/>} />

            <Route path="/login" element={isAuthenticated ? (<Navigate to={`/chat${location.search}`} replace />) : (<Login onLogin={handleLogin} onRegister={() => navigate(`/register${location.search}`)}/>)}/>

            <Route path="/register" element={isAuthenticated ? (<Navigate to={`/chat${location.search}`} replace />) : (<Register onBackToLogin={() => navigate(`/login${location.search}`)}/>)}/>

            <Route path="/chat" element={<ProtectedChatRoute />}/>

            <Route path="*" element={<Navigate to={isAuthenticated ? "/chat" : "/login"} replace/>}/>

        </Routes>
    );
}

function App() {
    return (
        <AuthInitializer>
            <AppRoutes />
        </AuthInitializer>
    );
}

export default App;
