import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { ChatMessage } from "../../types/chat";
import { peopleChatService } from "../../services/peopleChatService.ts";
import { mergeChatBackup } from "../../services/chatBackup.ts";
import { mergeChatHistory } from "../../services/chatHistoryReconciliation.ts";
import type { CreatedRoomMember } from "../../services/createRoomProtocol.ts";
import { getAuthenticatedUsername } from '../../services/loginService.ts';
import { confirmedRoomMemberNames } from '../../services/roomRoster.ts';
import { getRoomHistory, RoomHistoryReadError } from "../../services/roomChatService.ts";

type ConversationHistoryState = {
  requestId?: string;
  requestedPage?: number;
  roomMembers?: CreatedRoomMember[];
  roomOwner?: string;
  roomReportedOwner?: string;
  roomMembersError?: string;
  roomServerConfirmed?: boolean;
  loading: boolean;
  error: string | null;
  loadedPages: number[];
  hasMore: boolean;
};

interface MessagesState {
  messages: ChatMessage[];
  historyByChat: Record<string, ConversationHistoryState>;
}

type HistoryRejection = {message:string;roomMembers?:CreatedRoomMember[]};
type FetchHistoryArgs = { username: string; chatId: string; page?: number; force?: boolean };
type FetchHistoryResult = { chatId: string; page: number; messages: ChatMessage[]; roomMembers?: CreatedRoomMember[]; roomMembersError?: string; roomOwner?: string; roomReportedOwner?: string; roomServerConfirmed?:boolean };

export const fetchPeopleChatHistory = createAsyncThunk<
    FetchHistoryResult,
    FetchHistoryArgs,
    { rejectValue: HistoryRejection }
>("messages/fetchPeopleChatHistory", async ({ username, chatId, page = 1 }, { rejectWithValue, signal }) => {
  try {
    const messages = await peopleChatService.getHistory(username, page, signal);
    return { chatId, page, messages };
  } catch (error) {
    return rejectWithValue({message:error instanceof Error ? error.message : "Không thể tải lịch sử tin nhắn."});
  }
}, {
  condition: ({ chatId, page = 1, force = false }, { getState }) => {
    const state = getState() as { messages: MessagesState };
    const history = state.messages.historyByChat[chatId];
    return !history?.loading && (force || !history?.loadedPages.includes(page));
  },
});

export const fetchRoomChatHistory = createAsyncThunk<
    FetchHistoryResult, FetchHistoryArgs, {rejectValue:HistoryRejection}
>('messages/fetchRoomChatHistory', async ({username,chatId,page=1},{rejectWithValue,signal})=>{
  try { const result = await getRoomHistory(username,page,{signal,fallbackOnMalformed:false,fallbackOnTimeout:false}); const user=getAuthenticatedUsername(); if(!user||!confirmedRoomMemberNames(result.room.user,result.room.reportedOwner,result.serverConfirmed).some(name=>name.trim().toLowerCase()===user.trim().toLowerCase()))return rejectWithValue({message:'Chưa đủ dữ liệu xác minh thành viên nhóm. Lịch sử mới chưa được hiển thị.'}); return {chatId,page,messages:result.messages,roomMembers:result.room.user,roomMembersError:result.membersError,roomOwner:result.room.owner,roomReportedOwner:result.room.reportedOwner,roomServerConfirmed:result.serverConfirmed}; }
  catch(error){return rejectWithValue({message:error instanceof Error?error.message:'Không tải được lịch sử nhóm.',...(error instanceof RoomHistoryReadError && error.members!==undefined?{roomMembers:error.members}:{})});}
},{
  condition:({chatId,username,page=1,force=false},{getState})=>{
    const state=getState() as {messages:MessagesState;contacts:{groups:{id:string}[]}};
    if(!chatId.startsWith('room:') || username.trim().toLowerCase()!==chatId.slice(5).trim().toLowerCase() || !state.contacts.groups.some(group=>group.id.trim().toLowerCase()===chatId.slice(5).trim().toLowerCase()))return false;
    const history=state.messages.historyByChat[chatId];
    return !history?.loading && (force||!history?.loadedPages.includes(page));
  }
});

const initialState: MessagesState = {
  messages: [],
  historyByChat: {},
};

const messagesSlice = createSlice({
  name: "messages",
  initialState,
  reducers: {
    resetMessages: () => initialState,
    // CREATE/JOIN ACK is a verified snapshot, not a response to a paginated
    // history request. Keep it available even if the history API is broken.
    seedRoomSnapshot: (state, action:PayloadAction<{chatId:string;members?:CreatedRoomMember[];messages:ChatMessage[];owner?:string;membersError?:string}>)=>{
      const {chatId,members,messages,owner,membersError}=action.payload;
      if(!chatId.startsWith('room:')||messages.some(m=>m.chatId!==chatId||m.type!==1))return;
      const history=state.historyByChat[chatId]??{loading:false,error:null,loadedPages:[],hasMore:false};
      history.roomMembers=members;
      history.roomOwner=owner && members?.some(m=>m.name===owner)?owner:undefined;
      history.roomReportedOwner=owner;
      history.roomServerConfirmed=true;
      history.roomMembersError=membersError;
      history.error=null;
      history.loading=false;
      history.requestId=undefined; // a verified snapshot supersedes an older in-flight read
      state.historyByChat[chatId]=history;
      const current=state.messages.filter(m=>m.chatId===chatId);
      state.messages=state.messages.filter(m=>m.chatId!==chatId);
      state.messages.push(...mergeChatHistory(current,messages));
    },
    addMessage: (state, action: PayloadAction<ChatMessage>) => {
      const alreadyAdded = state.messages.some(
          (message) =>
              message.chatId === action.payload.chatId &&
              message.id === action.payload.id,
      );
      if (!alreadyAdded) {
        const item=action.payload;
        // Reconcile late realtime with history already present, rather than append blindly.
        const current=state.messages.filter(m=>m.chatId===item.chatId);
        state.messages=state.messages.filter(m=>m.chatId!==item.chatId);
        state.messages.push(...mergeChatHistory(current,[item]));
      }
    },
    replaceMessage: (state, action: PayloadAction<{ id: string; message: ChatMessage }>) => {
      const chatId = action.payload.message.chatId;
      const optimisticIndex = state.messages.findIndex(
          (message) => message.chatId === chatId && message.id === action.payload.id,
      );
      if (optimisticIndex < 0) return;

      const confirmedIndex = state.messages.findIndex(
          (message) => message.chatId === chatId && message.id === action.payload.message.id,
      );
      if (confirmedIndex >= 0 && confirmedIndex !== optimisticIndex) {
        state.messages[confirmedIndex].sendStatus = action.payload.message.sendStatus;
        state.messages[confirmedIndex].orderAt = state.messages[optimisticIndex].orderAt ?? state.messages[optimisticIndex].createdAt;
        state.messages[confirmedIndex].displayId = state.messages[optimisticIndex].displayId ?? action.payload.id;
        state.messages.splice(optimisticIndex, 1);
        return;
      }
      const knownServerIds=state.messages[optimisticIndex].knownServerIds;
      state.messages[optimisticIndex] = {...action.payload.message, orderAt:state.messages[optimisticIndex].orderAt ?? state.messages[optimisticIndex].createdAt, displayId:state.messages[optimisticIndex].displayId ?? action.payload.id,...(action.payload.message.id.startsWith('ack:')?{knownServerIds}:{})};
      const current=state.messages.filter(m=>m.chatId===chatId);
      state.messages=state.messages.filter(m=>m.chatId!==chatId);
      state.messages.push(...mergeChatHistory(current,[]));
    },
    setMessageStatus: (state, action: PayloadAction<{chatId:string;id:string;status:NonNullable<ChatMessage['sendStatus']>}>) => {
      const item = state.messages.find(m => m.chatId === action.payload.chatId && m.id === action.payload.id);
      if (item) {
        item.sendStatus = action.payload.status;
        if (action.payload.status==='unconfirmed') {
          const chatId=action.payload.chatId;
          const current=state.messages.filter(m=>m.chatId===chatId);
          state.messages=state.messages.filter(m=>m.chatId!==chatId);
          state.messages.push(...mergeChatHistory(current,[]));
        }
      }
    },
    removeMessage: (state, action: PayloadAction<{ chatId: string; id: string }>) => {
      state.messages = state.messages.filter(
          (message) => message.chatId !== action.payload.chatId || message.id !== action.payload.id,
      );
    },
    importLocalMessages: (state, action: PayloadAction<ChatMessage[]>) => {
      state.messages = mergeChatBackup(state.messages,action.payload);
    },
    clearConversationMessages: (state, action: PayloadAction<string>) => {
      state.messages = state.messages.filter(message => message.chatId !== action.payload);
      delete state.historyByChat[action.payload];
    },
    invalidateRoomMembership: (state, action:PayloadAction<string>) => {
      const history=state.historyByChat[action.payload];
      if(!history)return;
      history.roomServerConfirmed=false;
      history.roomMembers=undefined;
      history.roomOwner=undefined;
      history.roomReportedOwner=undefined;
      history.roomMembersError='Chưa xác minh được quyền thành viên từ máy chủ.';
      history.requestId=undefined;
      history.loading=false;
      history.loadedPages=[];
    },
    invalidateHistory: (state) => {
      for (const history of Object.values(state.historyByChat)) { history.loadedPages = []; history.roomOwner = undefined; history.roomReportedOwner = undefined; history.roomServerConfirmed = false; }
    },
    deleteMessage: (state, action: PayloadAction<string>) => {
      state.messages = state.messages.filter((message) => message.id !== action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
        .addCase(fetchPeopleChatHistory.pending, (state, action) => {
          const chatId = action.meta.arg.chatId;
          const history = state.historyByChat[chatId] ?? {
            loading: false,
            error: null,
            loadedPages: [],
            hasMore: false,
          };
          history.requestId = action.meta.requestId;
          history.requestedPage = action.meta.arg.page ?? 1;
          history.loading = true;
          history.error = null;
          state.historyByChat[chatId] = history;
        })
        .addCase(fetchPeopleChatHistory.fulfilled, (state, action) => {
          const { chatId, page, messages } = action.payload;
          if (state.historyByChat[chatId]?.requestId !== action.meta.requestId) return;
          const history = state.historyByChat[chatId] ?? {
            loading: false,
            error: null,
            loadedPages: [],
            hasMore: false,
          };
          state.historyByChat[chatId] = history;

          const currentMessages = state.messages.filter(message => message.chatId === chatId);
          state.messages = state.messages.filter(message => message.chatId !== chatId);
          state.messages.push(...mergeChatHistory(currentMessages, messages.map(message => ({...message, chatId, historyPage:page}))));

          history.loading = false;
          history.error = null;
          if (action.payload.roomMembers) history.roomMembers = action.payload.roomMembers;
          if (!history.loadedPages.includes(page)) history.loadedPages.push(page);
          history.loadedPages.sort((a, b) => a - b);
          if (page === Math.max(...history.loadedPages)) history.hasMore = messages.length === 50;
        })
        .addCase(fetchPeopleChatHistory.rejected, (state, action) => {
          const chatId = action.meta.arg.chatId;
          const history = state.historyByChat[chatId];
          if (!history || history.requestId !== action.meta.requestId) return;
          history.loading = false;
          history.error = action.payload?.message ?? action.error.message ?? "Không thể tải lịch sử tin nhắn.";
        })
        .addCase(fetchRoomChatHistory.pending, (state, action) => {
          const chatId = action.meta.arg.chatId;
          const history = state.historyByChat[chatId] ?? {
            loading: false,
            error: null,
            loadedPages: [],
            hasMore: false,
          };
          history.requestId = action.meta.requestId;
          history.requestedPage = action.meta.arg.page ?? 1;
          history.loading = true;
          history.error = null;
          state.historyByChat[chatId] = history;
        })
        .addCase(fetchRoomChatHistory.fulfilled, (state, action) => {
          const { chatId, page, messages } = action.payload;
          if (state.historyByChat[chatId]?.requestId !== action.meta.requestId) return;
          const history = state.historyByChat[chatId] ?? {
            loading: false,
            error: null,
            loadedPages: [],
            hasMore: false,
          };
          state.historyByChat[chatId] = history;

          const currentMessages = state.messages.filter(message => message.chatId === chatId);
          state.messages = state.messages.filter(message => message.chatId !== chatId);
          state.messages.push(...mergeChatHistory(currentMessages, messages.map(message => ({...message, chatId, historyPage:page}))));

          history.loading = false;
          history.error = null;
          history.roomMembers = action.payload.roomMembers;
          history.roomServerConfirmed = action.payload.roomServerConfirmed;
          history.roomMembersError = action.payload.roomMembersError;
          history.roomOwner = action.payload.roomOwner;
          history.roomReportedOwner = action.payload.roomReportedOwner;
          if (!history.loadedPages.includes(page)) history.loadedPages.push(page);
          history.loadedPages.sort((a, b) => a - b);
          if (page === Math.max(...history.loadedPages)) history.hasMore = messages.length === 50;
        })
        .addCase(fetchRoomChatHistory.rejected, (state, action) => {
          const chatId = action.meta.arg.chatId;
          const history = state.historyByChat[chatId];
          if (!history || history.requestId !== action.meta.requestId) return;
          history.loading = false;
          history.error = action.payload?.message ?? action.error.message ?? "Không thể tải lịch sử tin nhắn.";
          history.roomOwner = undefined;
          history.roomReportedOwner = undefined;
          history.roomServerConfirmed = false;
          // A valid roster in a named successful response can be shown even if the page is invalid.
          // Never mark the page loaded or synthesize messages.
          if (action.payload?.roomMembers !== undefined) {
            history.roomMembers = action.payload.roomMembers;
            history.roomMembersError = undefined;
          } else history.roomMembersError = 'Chưa lấy được danh sách thành viên từ máy chủ.';
        });
  },
});

export const { seedRoomSnapshot, resetMessages, addMessage, replaceMessage, setMessageStatus, removeMessage, clearConversationMessages, deleteMessage, importLocalMessages, invalidateHistory, invalidateRoomMembership } = messagesSlice.actions;
export default messagesSlice.reducer;
