import {requestCall} from '../services/callEvents';
import { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../store/store";
import type { ContactEntry } from "../types/contact";

import { verifiedGroupRole } from "../services/groupMembershipEvents.ts";
import { isSavedContact } from "../services/personalDirectory.ts";
import { normalizeSearch } from "../services/messageWorkspace.ts";
import { roomChatId } from "../services/roomChatProtocol";

type DirectoryTab = "friends" | "groups";

function normalize(value: string) {
  return normalizeSearch(value);
}

function DirectoryRows({ entries, isGroup, onOpenGroup, onOpenFriend, onCreateRoom, onAddFriend, emptyDefault, loading }: { onOpenFriend?: (entry: ContactEntry) => void; onCreateRoom?: () => void; onAddFriend?:()=>void; loading:boolean; emptyDefault: boolean; entries: ContactEntry[]; isGroup: boolean; onOpenGroup?: (entry: ContactEntry) => void }) {
  if (entries.length === 0) {
    if(loading)return <div className="directory-empty" role="status"><h2>Đang đồng bộ danh bạ…</h2><p>Đang kiểm tra dữ liệu từ máy chủ.</p></div>;
    return <div className="directory-empty"><span className="directory-empty-art"><i className={`bi bi-${isGroup ? "people-fill" : "person-lines-fill"}`} /></span><h2>{emptyDefault ? (isGroup ? "Chưa có nhóm nào" : "Chưa có liên hệ") : "Không tìm thấy kết quả phù hợp"}</h2><p>{emptyDefault && isGroup ? "Tạo nhóm để trò chuyện, chia sẻ và kết nối với nhiều người cùng lúc." : emptyDefault ? "Nhắn tin với một tài khoản hoặc lưu liên hệ để bắt đầu." : "Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm."}</p>{emptyDefault && isGroup && <button className="directory-primary" onClick={onCreateRoom}><i className="bi bi-plus-circle"/> Tạo nhóm ngay</button>}{emptyDefault&&!isGroup&&<button className="directory-primary" onClick={onAddFriend}><i className="bi bi-person-plus"/> Lưu liên hệ</button>}</div>;
  }

  return <div className="directory-rows">
    {entries.map((entry, index) => {
      const letter = normalize(entry.name.charAt(0)).charAt(0).toLocaleUpperCase("vi");
      const previousLetter = index > 0
        ? normalize(entries[index - 1].name.charAt(0)).charAt(0).toLocaleUpperCase("vi")
        : "";
      const showLetter = letter !== previousLetter;

      return <div key={entry.id}>
        {showLetter && <h3 className="directory-letter">{letter}</h3>}
        <article className="directory-entry">
          <span className={`directory-avatar ${isGroup ? "is-group" : ""}`} style={{ backgroundColor: entry.color }}>
            {entry.initials}
            {entry.online && <i className="online-dot" />}
          </span>
          <span className="directory-entry-copy">
            <strong>{entry.name}</strong>
            <span>{isGroup ? entry.detail : <><i className={`directory-presence ${entry.online === true ? "online" : ""}`}/>{entry.online === true ? "Đang hoạt động" : entry.online === false ? "Ngoại tuyến" : "Chưa xác minh trạng thái"}</>}</span>
          </span>
          {!isGroup && <div className="directory-actions"><details className="contact-profile-preview"><summary title="Xem hồ sơ" aria-label="Xem hồ sơ"><i className="bi bi-person-vcard"/></summary><div><strong>{entry.name}</strong><p>@{entry.id}</p><p>{entry.online===true?"Đang hoạt động":entry.online===false?"Ngoại tuyến":"Chưa xác minh trạng thái"}</p><small>Máy chủ chưa cung cấp hồ sơ chi tiết.</small></div></details><button title="Nhắn tin" aria-label="Nhắn tin" onClick={() => onOpenFriend?.(entry)}><i className="bi bi-chat-dots"/></button><button onClick={()=>requestCall(entry.id,"voice")} title="Gọi thoại" aria-label="Gọi thoại"><i className="bi bi-telephone"/></button><button onClick={()=>requestCall(entry.id,"video")} title="Gọi video" aria-label="Gọi video"><i className="bi bi-camera-video"/></button></div>}
          {isGroup && onOpenGroup && (
            <button type="button" className="directory-group-open" onClick={() => onOpenGroup(entry)}>
              <i className="bi bi-chat-dots" /> Mở nhóm
            </button>
          )}
        </article>
      </div>;
    })}
  </div>;
}

export function ContactDirectory({onRefresh, onCreateRoom, onJoinRoom, onOpenGroup, onOpenFriend, onAddFriend, currentUserId, personalContacts, savedContactNames}: {
  currentUserId: string;
  personalContacts: ContactEntry[];
  savedContactNames: readonly string[];
  onOpenFriend?: (entry: ContactEntry) => void;
  onAddFriend?: () => void;
  onRefresh?: () => void;
  onCreateRoom?: () => void;
  onJoinRoom?: () => void;
  onOpenGroup?: (entry: ContactEntry) => void;
}) {
  const friends = personalContacts;
  const savedCount=useMemo(()=>friends.filter(row=>isSavedContact(row.id,savedContactNames)).length,[friends,savedContactNames]);
  const groups = useSelector((state: RootState) => state.contacts.groups);
  const loading = useSelector((state: RootState) => state.contacts.loading);
  const error = useSelector((state: RootState) => state.contacts.error);
  const [activeTab, setActiveTab] = useState<DirectoryTab>("friends");
  const history = useSelector((state: RootState) => state.messages.historyByChat);
  const [filter, setFilter] = useState("all");
  const role = (entry: ContactEntry) => verifiedGroupRole(history[roomChatId(entry.name)],currentUserId);
  const [query, setQuery] = useState("");
  const [ascending, setAscending] = useState(true);
  const entries = activeTab === "friends" ? friends : groups;
  const filteredEntries = useMemo(() => {
    const normalizedQuery = normalize(query.trim());
    return entries
        .filter((entry) => normalize(entry.name).includes(normalizedQuery) || normalize(entry.id).includes(normalizedQuery))
        .filter(entry => filter === "all" || (filter === "saved" && isSavedContact(entry.id,savedContactNames)) || (filter === "online" && entry.online === true) || (filter === "offline" && entry.online === false) || (filter === "unknown" && entry.online === undefined) || (filter === "owner" && verifiedGroupRole(history[roomChatId(entry.name)],currentUserId) === "owner") || (filter === "joined" && verifiedGroupRole(history[roomChatId(entry.name)],currentUserId) === "non_owner"))
        .sort((a, b) => a.name.localeCompare(b.name, "vi", { sensitivity: "base" }) * (ascending ? 1 : -1));
  }, [ascending, query, entries, filter, history, currentUserId,savedContactNames]);

  const isFriends = activeTab === "friends";
  const title = isFriends ? "Danh bạ liên hệ" : "Danh sách nhóm";

  return <>
    <section className="contact-nav-panel" aria-label="Chọn loại danh bạ">
      <header className="contact-nav-header">
        <h1>Danh bạ</h1><button className="directory-icon" title="Tìm người dùng" onClick={onAddFriend}><i className="bi bi-person-plus"/></button>
      </header>
      <div className="contact-nav-options">
        <button className={`contact-nav-option ${isFriends ? "is-active" : ""}`} aria-pressed={isFriends} onClick={() => {setActiveTab("friends");setFilter("all");setQuery("");}}>
          <span className="contact-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1.5a6.5 6.5 0 0 1 13 0V20M16 5a3.5 3.5 0 0 1 0 6.8M18 14a5 5 0 0 1 3.5 4.8V20"/></svg></span>
          <span className="contact-option-copy"><strong>Bạn bè</strong><small>Đã trò chuyện hoặc đã lưu</small></span>
          <span className="contact-option-count">{friends.length}</span>
        </button>
        <button className={`contact-nav-option ${!isFriends ? "is-active" : ""}`} aria-pressed={!isFriends} onClick={() => {setActiveTab("groups");setFilter("all");setQuery("");}}>
          <span className="contact-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20v-1.5a6.5 6.5 0 0 1 13 0V20M16 15a5 5 0 0 1 5 5"/></svg></span>
          <span className="contact-option-copy"><strong>Nhóm</strong><small>Danh sách nhóm</small></span>
          <span className="contact-option-count">{groups.length}</span>
        </button>
      </div>
    </section>

    <section className="directory-panel" aria-label={title}>
      <header className="directory-header">
        <div className="directory-title-row">
          <div>
            <h2>{title}</h2>{isFriends&&<small>Người đã trò chuyện và liên hệ đã lưu trên thiết bị này.</small>}
          </div>
          <button className="directory-primary" onClick={isFriends ? onAddFriend : onCreateRoom}><i className={`bi bi-${isFriends ? "person-plus" : "plus-lg"}`}/> {isFriends ? "Lưu liên hệ" : "Tạo nhóm"}</button>
        </div>
        <label className="directory-search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isFriends ? "Tìm kiếm bạn bè" : "Tìm kiếm nhóm"} aria-label={isFriends ? "Tìm kiếm bạn bè" : "Tìm kiếm nhóm"} />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="Xóa tìm kiếm">×</button>}
        </label>
        <div className="directory-toolbar">
          <div className="directory-filters">{(isFriends ? [{id:"all",label:"Tất cả",count:friends.length},{id:"saved",label:"Đã lưu",count:savedCount},{id:"online",label:"Đang hoạt động",count:friends.filter(f=>f.online===true).length},{id:"offline",label:"Ngoại tuyến",count:friends.filter(f=>f.online===false).length},{id:"unknown",label:"Chưa xác minh",count:friends.filter(f=>f.online===undefined).length},{id:"blocked",label:"Bị chặn",count:null}] : [{id:"all",label:"Tất cả",count:groups.length},{id:"owner",label:"Nhóm của tôi",count:groups.filter(g=>role(g)==="owner").length},{id:"joined",label:"Đã tham gia",count:groups.filter(g=>role(g)==="non_owner").length},{id:"invites",label:"Lời mời",count:null}]).map(item=><button key={item.id} className={`directory-filter ${filter===item.id?"active":""}`} disabled={item.count===null} title={item.count===null?"API chưa hỗ trợ danh sách này":undefined} onClick={()=>setFilter(item.id)}>{item.id==="online" || item.id==="offline" ? <i className={`directory-presence ${item.id==="online"?"online":""}`}/> : null}{item.label}{item.count!==null?` (${item.count})`:""}</button>)}</div>
          <button className="directory-icon" title="Làm mới" onClick={onRefresh} disabled={loading}><i className="bi bi-arrow-clockwise"/></button>
          {!isFriends && <button className="directory-sort" onClick={onJoinRoom}>Tham gia nhóm</button>}
          <button className="directory-sort" onClick={() => setAscending((value) => !value)} aria-label={`Sắp xếp ${ascending ? "Z đến A" : "A đến Z"}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14m0 0-4-4m4 4 4-4M16 5h5l-5 7h5m-5 7h5"/></svg>
            {ascending ? "A → Z" : "Z → A"}
          </button>
        </div>
      </header>
      {error && <p role="alert" className="login-error" style={{margin: '0 20px 10px'}}>{error}</p>}
      <DirectoryRows entries={filteredEntries} isGroup={!isFriends} onOpenGroup={onOpenGroup} onOpenFriend={onOpenFriend} onCreateRoom={onCreateRoom} onAddFriend={onAddFriend} loading={loading} emptyDefault={!query && filter === "all"} />
    </section>
  </>;
}
