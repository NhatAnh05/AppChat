import { stampMediaTransmission } from '../services/mediaTransmission.ts';
import { clientId } from "../utils/clientId.ts";
import { verifiedMediaRoomMembers } from '../services/groupMediaRoster.ts';
import { groupPoll, groupAnnouncement } from '../services/groupContent.ts';
import MediaDraft, {type DraftFile} from './MediaDraft';
import CameraCapture from './CameraCapture';
import {encodeChatContent} from '../services/chatContentCodec.ts';
import { isHistoryUnsupported } from "../services/chatHistoryTransport.ts";
import VoicePreview from "./VoicePreview";
import { currentSessionSignal, assertCurrentSession, isCurrentSession } from '../services/sessionScope.ts';
import { type FormEvent, useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { addMessage, setMessageStatus, replaceMessage, fetchPeopleChatHistory, fetchRoomChatHistory } from "../features/messages/messagesSlice";
import { peopleChatService, UnconfirmedSendError, canSendBackgroundControls } from "../services/peopleChatService";
import { roomAccessDenied, roomAccessVersion } from '../services/roomAccessState.ts';
import { sendRoomMessage } from "../services/roomChatService.ts";
import { roomNameFromChatId } from "../services/roomChatProtocol.ts";
import { MAX_MEDIA_ATTACHMENTS, makeMediaMessage } from "../services/mediaMessages.ts";
import { uploadMedia, validateMediaFile } from "../services/mediaUpload";
import { type LyraMediaKind } from "../services/mediaMessage";
import { makeControl, makeReply, makeExpiring, type ReplyReference } from "../services/messageInteractions";
import type { AppDispatch, RootState } from "../store/store";
import { hasLinkedServerHistory } from "../services/chatHistoryReconciliation.ts";
import { useVoiceRecorder } from "../services/useVoiceRecorder.ts";
import { readDraft, saveDraft } from "../services/conversationStorage.ts";

type MessageInputProps = {
  quickEmoji?:string;
  chatId: string;
  currentUserId: string;
  onMessageSent?: () => void;
  isGroup?: boolean;
  groupAccessVerified?:boolean;
  replyTo?: ReplyReference | null;
  mentionRequest?: {id:number;text:string}|null;
  onCancelReply?: () => void;
};

export default function MessageInput({ quickEmoji="👍",chatId, currentUserId, onMessageSent, isGroup = false, groupAccessVerified=true, replyTo, mentionRequest, onCancelReply }: MessageInputProps) {
  const [workspaceSession] = useState(currentSessionSignal);
  const voice = useVoiceRecorder(workspaceSession);
  const roomGrant = useRef<{draft:DraftFile[];at:number;version:number;promise:Promise<string[]>}|null>(null);
  const [content, setContent] = useState(() => readDraft(currentUserId, chatId));
  // Tự động lưu bản nháp theo tài khoản/hội thoại ngay khi nội dung thay đổi.
  useEffect(() => saveDraft(currentUserId, chatId, content), [currentUserId, chatId, content]);
  const [groupDraft,setGroupDraft]=useState<'poll'|'announcement'|null>(null);
  const [question,setQuestion]=useState('');
  const [options,setOptions]=useState('');
  const [expiry,setExpiry]=useState(0);
  const [sending, setSending] = useState(false);
  const [inputError, setInputError] = useState('');
  const [uncertainId, setUncertainId] = useState<string | null>(null);
  const appliedMention = useRef<number | null>(null);
  useEffect(() => {
    if (!mentionRequest || appliedMention.current === mentionRequest.id) return;
    appliedMention.current = mentionRequest.id;
    setContent(previous => `${previous}${previous && !/\s$/.test(previous) ? ' ' : ''}${mentionRequest.text}`);
    inputRef.current?.focus();
  }, [mentionRequest]);
  const sendBusyRef = useRef(false);
  const [mediaDraft,setMediaDraft]=useState<DraftFile[]|null>(null);
  const [cameraOpen,setCameraOpen]=useState(false);
  const uploading = Boolean(mediaDraft);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedKind = useRef<LyraMediaKind>("file");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [mediaMenuOpen, setMediaMenuOpen] = useState(false);
  const mediaMenuRef = useRef<HTMLDivElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const emojis = ["😀", "😄", "😂", "🥰", "😍", "😊", "😉", "😎", "🥹", "😭", "😢", "😡", "👍", "👎", "👏", "🙏", "💪", "🤝", "❤️", "💚", "💛", "🎉", "🔥", "✨", "👋", "✅", "💯", "🌸", "🌿", "🍀"];

  useEffect(() => {
    if (!emojiOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!emojiPanelRef.current?.contains(event.target as Node)) setEmojiOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEmojiOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [emojiOpen]);

  useEffect(() => {
    if (!mediaMenuOpen) return;
    const closeWhenOutside = (event: PointerEvent) => {
      if (!mediaMenuRef.current?.contains(event.target as Node)) setMediaMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMediaMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeWhenOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeWhenOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mediaMenuOpen]);

  const insertEmoji = (emoji: string) => {
    setInputError('');
    const input = inputRef.current;
    const start = input?.selectionStart ?? content.length;
    const end = input?.selectionEnd ?? content.length;
    const next = content.slice(0, start) + emoji + content.slice(end);
    setContent(next);
    setEmojiOpen(false);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const dispatch = useDispatch<AppDispatch>();
  const messages = useSelector((state: RootState) => state.messages.messages);

  const linkedHistory = hasLinkedServerHistory(messages, chatId, uncertainId);
  const visibleError = linkedHistory ? '' : inputError;
  const groupUncertain = isGroup && Boolean(uncertainId) && messages.some(m=>m.chatId===chatId&&m.id===uncertainId&&m.sendStatus==='unconfirmed');

  const sendContent = async (value: string, clearInput = false, session = workspaceSession) => {
    assertCurrentSession(session);
    if(isGroup&&!groupAccessVerified)throw new Error("Chưa xác minh được quyền thành viên nhóm. Hãy làm mới nhóm trước khi gửi.");
    const trimmedContent = stampMediaTransmission(value.trim());
    if (!trimmedContent) return;
    if (encodeChatContent(trimmedContent).length>10000) throw new Error("Tin nhắn vượt giới hạn 10000 ký tự API.");
    if (sendBusyRef.current) throw new Error("Đang gửi một tin nhắn khác, vui lòng thử lại.");
    const knownMessageIds = messages.filter(m => m.chatId === chatId).map(m => m.id);
    const sentAt = new Date().toISOString();
    const optimisticId = `local:${clientId()}`;
    sendBusyRef.current = true;
    setSending(true);
    if (clearInput) setContent("");
    dispatch(addMessage({
      id: optimisticId, chatId, senderId: currentUserId, senderName: currentUserId,
      recipientId: isGroup ? roomNameFromChatId(chatId) : chatId, content: trimmedContent,
      createdAt: sentAt, orderAt: sentAt, knownServerIds:knownMessageIds.filter(id=>! /^(local|live|ack):/.test(id)), type: isGroup ? 1 : 0, sendStatus:'pending',
    }));
    try {
      const confirmed = isGroup
        ? await sendRoomMessage(roomNameFromChatId(chatId), trimmedContent, {knownMessageIds})
        : await peopleChatService.sendMessage(currentUserId, chatId, trimmedContent, knownMessageIds);
      assertCurrentSession(session);
      if (!confirmed) throw new UnconfirmedSendError("Máy chủ chưa xác nhận tin nhắn.");
      dispatch(replaceMessage({ id: optimisticId, message: { ...confirmed, chatId, orderAt: sentAt, sendStatus:'confirmed' } }));
      onMessageSent?.();
      if (clearInput) onCancelReply?.();
    } catch (error) {
      if (isCurrentSession(session)) {
        if(isGroup && clearInput && roomAccessDenied(roomNameFromChatId(chatId))) {saveDraft(currentUserId,chatId,content.trim()||trimmedContent);}
        const uncertain = error instanceof UnconfirmedSendError;
        dispatch(setMessageStatus({chatId,id:optimisticId,status:uncertain?'unconfirmed':'failed'}));
        if (uncertain) {
          setUncertainId(optimisticId);
          if(clearInput || replyTo)onCancelReply?.();
          const args={username:isGroup?roomNameFromChatId(chatId):chatId,chatId,page:1,force:true};
          if (!isHistoryUnsupported(isGroup?'room':'people',args.username)) void dispatch(isGroup?fetchRoomChatHistory(args):fetchPeopleChatHistory(args));
        } // Failed content remains in its retryable bubble, not duplicated in composer.
      }
      throw error;
    } finally { sendBusyRef.current=false; setSending(false); }
  };

  const lastTyping=useRef(0);
  const notifyTyping=()=>{if(!canSendBackgroundControls()||isGroup||!isCurrentSession(workspaceSession)||document.visibilityState!=='visible'||sendBusyRef.current||Date.now()-lastTyping.current<4000)return;lastTyping.current=Date.now();void peopleChatService.sendMessage(currentUserId,chatId,makeControl('typing',''),messages.filter(m=>m.chatId===chatId).map(m=>m.id)).catch(()=>{});};
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mediaDraft || cameraOpen || sendBusyRef.current || voice.phase!=="idle" || voice.file) return;
    setUncertainId(null);
    setInputError('');
    const value=content.trim()?content:quickEmoji;
    if(expiry&&replyTo){setInputError("Tin tự biến mất chưa hỗ trợ trả lời tin nhắn.");return;}
    try { await sendContent(expiry&&!isGroup ? makeExpiring(value,expiry) : replyTo ? makeReply(value, replyTo) : value, true); setExpiry(0); }
    catch (error) { setInputError(error instanceof Error ? error.message : "Không gửi được tin nhắn."); }
  };

  const chooseMedia = (kind: LyraMediaKind) => {
    if (mediaDraft || cameraOpen || sendBusyRef.current || voice.phase!=="idle" || voice.file) return;
    setMediaMenuOpen(false);
    selectedKind.current = kind;
    if (fileInputRef.current) {
      fileInputRef.current.multiple = kind !== "audio";
      fileInputRef.current.accept = kind === "image" ? "image/*" : kind === "video" ? "video/*" : kind === "gif" ? "image/gif" : ".pdf,.txt,.csv,.zip,.docx,.xlsx,.pptx,image/*,video/*";
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleMediaFiles = async (files: File[], kind = selectedKind.current) => {
    if (!files.length || mediaDraft || sendBusyRef.current || !isCurrentSession(workspaceSession)) return;
    if (files.length > MAX_MEDIA_ATTACHMENTS) {setInputError(`Chọn tối đa ${MAX_MEDIA_ATTACHMENTS} tệp mỗi lần.`);return;}
    if (files.some(file=>!file.size||file.size>25*1024*1024)) {setInputError('Mỗi tệp phải lớn hơn 0 và không vượt 25 MiB.');return;}
    if(files.reduce((total,file)=>total+file.size,0)>100*1024*1024){setInputError('Tổng dung lượng album không vượt 100 MiB để tránh mất tệp khỏi cache.');return;}
    try { files.forEach(file=>validateMediaFile(file,kind)); } catch(error) { setInputError(error instanceof Error?error.message:String(error)); return; }
    setInputError('');setMediaDraft(files.map(file=>({file,kind}))); 
  };

  const kindFromFile = (file: File): LyraMediaKind => file.type === 'image/gif' ? 'gif' :
    file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'file';
  const pasteMedia = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const files = Array.from(event.clipboardData.files);
    if (!files.length) return; // Giữ nguyên thao tác dán văn bản thông thường.
    event.preventDefault();
    if(cameraOpen||mediaDraft||voice.phase!=='idle'||voice.file)return;
    selectedKind.current = files.length===1?kindFromFile(files[0]):'file';
    void handleMediaFiles(files);
  };
  const dropMedia = (event: React.DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) return;
    if(cameraOpen||mediaDraft||voice.phase!=='idle'||voice.file)return;
    selectedKind.current = files.length===1?kindFromFile(files[0]):'file';
    void handleMediaFiles(files);
  };

  const getRoomMembers=()=>{
    if(isGroup&&!groupAccessVerified)return Promise.reject(new Error("Chưa xác minh được quyền thành viên nhóm."));
    const now=Date.now();
    const room=roomNameFromChatId(chatId);
    const version=roomAccessVersion(room);
    if(!roomAccessDenied(room)&&roomGrant.current&&roomGrant.current.version===version&&roomGrant.current.draft===mediaDraft&&now-roomGrant.current.at<15000)return roomGrant.current.promise;
    const promise=verifiedMediaRoomMembers(roomNameFromChatId(chatId),currentUserId,workspaceSession);
    if(mediaDraft){roomGrant.current={draft:mediaDraft,at:now,version,promise};void promise.catch(()=>{if(roomGrant.current?.promise===promise)roomGrant.current=null;});}
    return promise;
  };
  const sendAlbum=async(value:string)=>{
    assertCurrentSession(workspaceSession);
    const encoded=replyTo?makeReply(value,replyTo):value;
    if(encodeChatContent(encoded).length>10000)throw new Error('Album vượt giới hạn 10000 ký tự API. Hãy bỏ bớt tệp hoặc rút ngắn chú thích.');
    setUncertainId(null);setInputError('');
    try { await sendContent(encoded,false,workspaceSession); onCancelReply?.(); }
    catch(error) { setInputError(error instanceof Error?error.message:String(error)); }
    // Failed or unconfirmed sends are retained in the message bubble; do not resend from the draft.
    if(mediaDraft?.some(row=>row.kind==='audio'))voice.clearFile();
  };
  if(isGroup&&!groupAccessVerified)return <div className="lyra-composer-error" role="status">Chưa xác minh được quyền thành viên. Hãy làm mới thông tin nhóm trước khi gửi. Bản nháp vẫn được giữ lại.</div>;
  return (
      <form className={`message-input-container ${replyTo || visibleError ? "has-reply" : ""}`} onSubmit={handleSubmit}
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }} onDrop={dropMedia}>
        {mediaDraft&&<MediaDraft files={mediaDraft} session={workspaceSession} upload={(file,kind,signal,onProgress)=>uploadMedia(file,kind,currentUserId,isGroup?roomNameFromChatId(chatId):chatId,isGroup,workspaceSession,{signal,onProgress,roomMembers:isGroup?getRoomMembers:undefined})} onSend={sendAlbum} onClose={()=>setMediaDraft(null)}/>}
        {cameraOpen&&<CameraCapture session={workspaceSession} onClose={()=>setCameraOpen(false)} onCapture={(file,kind)=>{setCameraOpen(false);void handleMediaFiles([file],kind);}}/>}
        {visibleError && <div className={`lyra-composer-error${groupUncertain?' lyra-composer-uncertain':''}`} role={groupUncertain?'status':'alert'}>
          <span>{groupUncertain?'Chưa có xác nhận từ máy chủ. Không gửi lại ngay để tránh trùng tin.':visibleError}</span>
          <button type="button" onClick={() => setInputError('')} aria-label="Đóng thông báo lỗi">×</button>
        </div>}
        {isGroup && groupDraft && <section className="lyra-group-content-draft">
          <strong>{groupDraft==='poll'?'Tạo bình chọn':'Tạo thông báo nhóm'}</strong>
          <textarea aria-label="Nội dung" maxLength={groupDraft==='poll'?200:1000} value={question} onChange={e=>setQuestion(e.target.value)} placeholder={groupDraft==='poll'?'Câu hỏi bình chọn':'Nội dung thông báo'}/>
          {groupDraft==='poll'&&<textarea aria-label="Các lựa chọn" value={options} onChange={e=>setOptions(e.target.value)} placeholder="Mỗi lựa chọn một dòng (2–6 lựa chọn)" maxLength={606}/>}
          <div><button type="button" disabled={sending} onClick={()=>setGroupDraft(null)}>Hủy</button><button type="button" disabled={sending} onClick={()=>{try{const value=groupDraft==='poll'?groupPoll(question,options.split('\n')):groupAnnouncement(question);setInputError('');setUncertainId(null);setGroupDraft(null);void sendContent(value).catch(e=>setInputError(e instanceof Error?e.message:String(e)));}catch(e){setInputError(e instanceof Error?e.message:String(e));}}}>Gửi vào nhóm</button></div>
        </section>}
        {replyTo && <div className="lyra-reply-composer" aria-label="Đang trả lời tin nhắn">
          <i className="bi bi-reply" aria-hidden="true" />
          <div><strong>Trả lời {replyTo.sender}</strong><span>{replyTo.excerpt}</span></div>
          <button type="button" title="Hủy trả lời" aria-label="Hủy trả lời" onClick={onCancelReply}><i className="bi bi-x-lg" /></button>
        </div>}
        {(voice.phase!=='idle'||voice.file||voice.error||voice.warning) && <div className="lyra-voice-controls" role="status">
          {voice.error && <span role="alert">{voice.error}</span>}
          {voice.warning && <span className="lyra-voice-warning">{voice.warning}</span>}
          {voice.phase==='permission'&&<span>Đang yêu cầu quyền microphone…</span>}
          {voice.phase==='recording'&&<><span>Đang ghi âm · {voice.elapsed}s / 120s · {voice.device}</span><meter min={0} max={1} value={voice.level} aria-label="Mức tín hiệu microphone"/><button type="button" onClick={voice.stop}>Dừng</button></>}
          {voice.phase==='stopping'&&<span>Đang hoàn tất bản ghi…</span>}
          {voice.file&&<><span>Nghe thử trước khi gửi · {(voice.file.size/1024).toFixed(0)} KB</span><VoicePreview file={voice.file}/><button type="button" disabled={uploading||sending||cameraOpen} onClick={()=>{if(voice.file)void handleMediaFiles([voice.file],'audio');}}>Gửi ghi âm</button></>}
          <button type="button" disabled={uploading||sending||cameraOpen} onClick={voice.cancel}>Hủy</button>
        </div>}
        <input ref={fileInputRef} type="file" hidden onChange={e => void handleMediaFiles(Array.from(e.target.files ?? []))} />
        {expiry>0&&!isGroup&&<select aria-label="Thời hạn tin nhắn" value={expiry} onChange={e=>setExpiry(Number(e.target.value))}><option value={0}>Tắt tự ẩn</option><option value={30}>30 giây</option><option value={60}>1 phút</option><option value={300}>5 phút</option><option value={3600}>1 giờ</option></select>}
        <div className="media-attach-anchor" ref={mediaMenuRef}>
          <button
              type="button"
              className="media-plus-toggle"
              title={`Đính kèm ảnh, video, GIF hoặc tệp (tối đa ${MAX_MEDIA_ATTACHMENTS})`}
              aria-label="Thêm nội dung đính kèm"
              aria-haspopup="menu"
              aria-expanded={mediaMenuOpen}
              disabled={Boolean(mediaDraft)||cameraOpen||uploading || sending || voice.phase!=="idle" || Boolean(voice.file)}
              onClick={() => { setEmojiOpen(false); setMediaMenuOpen(open => !open); }}
          >
            <i className={`bi ${mediaMenuOpen ? "bi-x-lg" : "bi-plus-lg"}`} aria-hidden="true" />
          </button>
          {mediaMenuOpen && (
              <div className="media-attach-menu" role="menu" aria-label="Chọn loại tệp đính kèm">
                {!isGroup&&<button type="button" onClick={()=>{setExpiry(60);setMediaMenuOpen(false);}}><i className="bi bi-hourglass"/> Tin nhắn tự biến mất</button>}
                {isGroup&&<><button type="button" role="menuitem" onClick={()=>{setContent(old=>`${old}${old?' ':''}@all `);setMediaMenuOpen(false);inputRef.current?.focus();}}><i className="bi bi-at"/> Nhắc tất cả (@all)</button>
                <button type="button" role="menuitem" onClick={()=>{setGroupDraft('poll');setQuestion('');setOptions('');setMediaMenuOpen(false);}}><i className="bi bi-bar-chart"/> Bình chọn</button>
                <button type="button" role="menuitem" onClick={()=>{setGroupDraft('announcement');setQuestion('');setMediaMenuOpen(false);}}><i className="bi bi-megaphone"/> Thông báo nhóm</button></>}
                <button type="button" role="menuitem" onClick={() => chooseMedia("image")}> <i className="bi bi-image" aria-hidden="true" /> <span>Hình ảnh</span> </button>
                <button type="button" role="menuitem" onClick={() => chooseMedia("video")}> <i className="bi bi-camera-video" aria-hidden="true" /> <span>Video</span> </button>
                <button type="button" role="menuitem" onClick={() => chooseMedia("gif")}> <i className="bi bi-filetype-gif" aria-hidden="true" /> <span>GIF</span> </button>
                <button type="button" role="menuitem" onClick={()=>{setMediaMenuOpen(false);setCameraOpen(true);}}><i className="bi bi-camera"/> Camera</button>
                <button type="button" role="menuitem" onClick={() => chooseMedia("file")}> <i className="bi bi-paperclip" aria-hidden="true" /> <span>Tệp</span> </button>
              </div>
          )}
        </div>
        <button type="button" className="quick-action-button" title="Gửi hình ảnh" aria-label="Gửi hình ảnh" disabled={Boolean(mediaDraft)||cameraOpen||uploading || sending || voice.phase!=="idle" || Boolean(voice.file)} onClick={() => chooseMedia("image")}>
          <i className="bi bi-image" aria-hidden="true" />
        </button>
        <button type="button" className="quick-action-button" title="Đính kèm tệp" aria-label="Đính kèm tệp" disabled={Boolean(mediaDraft)||cameraOpen||uploading || sending || voice.phase!=="idle" || Boolean(voice.file)} onClick={() => chooseMedia("file")}>
          <i className="bi bi-paperclip" aria-hidden="true" />
        </button>
        <div className="emoji-picker-anchor" ref={emojiPanelRef}>
          <button
              type="button"
              className="emoji-toggle"
              aria-label="Chọn biểu tượng cảm xúc"
              title="Gửi emoji"
              aria-expanded={emojiOpen}
              onClick={() => setEmojiOpen((open) => !open)}
          >
            <i className="bi bi-emoji-smile" aria-hidden="true" />
          </button>
          {emojiOpen && (
              <div className="emoji-picker" role="group" aria-label="Biểu tượng cảm xúc">
                <div className="emoji-picker-title">Sticker</div><div className="emoji-picker-grid">{['lyra-cat','lyra-bear','lyra-rabbit','lyra-happy','lyra-love','lyra-party'].map(sticker=><button key={sticker} type="button" className="emoji-choice" onClick={()=>{setEmojiOpen(false);void sendContent(makeMediaMessage([{kind:'sticker',sticker}])).catch(e=>setInputError(String(e)));}}><img width="48" height="48" src={`${import.meta.env.BASE_URL}stickers/${sticker}.svg`} alt={sticker}/></button>)}</div><div className="emoji-picker-title">Chọn emoji</div>
                <div className="emoji-picker-grid">
                  {emojis.map((emoji) => (
                      <button key={emoji} type="button" className="emoji-choice" title={emoji} onClick={() => insertEmoji(emoji)}>{emoji}</button>
                  ))}
                </div>
              </div>
          )}
        </div>
        <input
            ref={inputRef}
            className="message-input"
            type="text"
            placeholder={"Nhập tin nhắn..."}
            value={content}
            onChange={(event) => {setContent(event.target.value);if(event.target.value.trim())notifyTyping();}}
            onPaste={pasteMedia}
            aria-label={"Nội dung tin nhắn"}
        />
        <button type="button" className="voice-action-button" title="Ghi âm" aria-label="Ghi âm" disabled={Boolean(mediaDraft)||cameraOpen||uploading||sending||voice.phase!=="idle"||Boolean(voice.file)} onClick={()=>void voice.start()}>
          <i className="bi bi-mic" aria-hidden="true" />
        </button>
        <button className="send-button" type="submit" disabled={Boolean(mediaDraft)||cameraOpen|| uploading || sending || voice.phase!=="idle" || Boolean(voice.file)}>
          {uploading ? "Tệp đính kèm" : sending ? "Đang gửi..." : content.trim()?<><i className="bi bi-send" aria-hidden="true"/> Gửi</>:<span aria-label="Gửi emoji mặc định">{quickEmoji}</span>}
        </button>
      </form>
  );
}
