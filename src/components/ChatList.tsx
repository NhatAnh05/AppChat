import type { GroupFilter } from "../services/groupMembershipEvents.ts";
import { normalizeGroupSearch, matchingGroupNames } from '../services/groupManagement.ts';
import type {ChatCustomization,ChatCustomizations} from '../services/chatCustomization';
import { useEffect, useMemo, useState } from "react";
import type { Chat } from "../types/chat";
import { ChatItem } from "./ChatItem";
import { userService } from "../services/userService";

type ChatListProps = {
  chats: Chat[];
  custom?:ChatCustomizations; onCustomize?:(id:string,patch:ChatCustomization)=>void; onUnread?:(id:string)=>void; onRead?:(id:string)=>void; onDelete?:(id:string)=>void; onArchive?:(id:string)=>void;
  selectedId?: string;
  onSelect: (chat: Chat) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onSearchUser: (username: string) => void;
  searchingUser: boolean;
  groupSearchNames?: string[];
  onJoinSearch?: (name:string)=>void;
  onCompose: () => void;
  onRefresh?:()=>void;
  listLoading?:boolean;
  listError?:string|null;
  groupMode?: boolean;
  groupRole?: (chat: Chat) => string;
  groupFilter?: GroupFilter;
  onGroupFilterChange?: (filter:GroupFilter)=>void;
};

type SearchResult = {
  keyword: string;
  username: string | null;
  error: string;
};

export function ChatList({chats, selectedId, onSelect, query, onQueryChange, onSearchUser, searchingUser, groupSearchNames=[], onJoinSearch, onCompose, groupMode = false, groupRole,groupFilter="all",onGroupFilterChange,onRefresh,listLoading,listError,custom,onCustomize,onUnread,onRead,onDelete,onArchive}: ChatListProps) {
  const [groupSort,setGroupSort]=useState(false);
  const [filter, setFilter] = useState<"all" | "people" | "group" | "unread">("all");
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null);
  const [checkingKeyword, setCheckingKeyword] = useState("");
  const keyword = query.trim();

  // Các cuộc trò chuyện hiện có
  const filteredChats = useMemo(() =>
          chats.filter((chat) =>
              (groupMode ? chat.kind === 'group' && (groupFilter === 'all' || groupRole?.(chat) === groupFilter) : (filter === "all" ? true : filter === "unread" ? Boolean(chat.unreadCount||chat.manuallyUnread) : (chat.kind ?? "people") === filter)) && [chat.name,chat.localAlias??chat.name].some(name=>groupMode?normalizeGroupSearch(name).includes(normalizeGroupSearch(keyword)):name.toLowerCase().includes(keyword.toLowerCase()))
          ).sort((a,b)=>groupMode && groupSort ? a.name.localeCompare(b.name,"vi") : 0), [chats, keyword, filter, groupMode, groupFilter, groupRole, groupSort]
  );

  const matchedGroupNames = useMemo(
      () => groupMode ? matchingGroupNames(groupSearchNames, keyword, chats.filter(chat => chat.kind === 'group').map(chat => chat.name)) : [],
      [groupMode, groupSearchNames, keyword, chats],
  );

  // Kiểm tra username có tồn tại trong danh sách chat hay chưa.
  const existingChat = useMemo(() =>
          chats.find(
              (chat) =>
                  [chat.name,chat.localAlias??chat.name].some(name=>name.toLowerCase() === keyword.toLowerCase())
          ), [chats, keyword]
  );

  // Chỉ lấy kết quả tương ứng với từ khóa hiện tại.
  const foundUser = searchResult?.keyword.toLowerCase() === keyword.toLowerCase() ? searchResult.username : null;
  const searchError = searchResult?.keyword.toLowerCase() === keyword.toLowerCase() ? searchResult.error : "";

  // Tìm kiếm tài khoản sau khi người dùng ngừng gõ 500ms.
  useEffect(() => {
    if (groupMode || !keyword || existingChat) {
      return;
    }

    let cancelled = false;

    const timeout = window.setTimeout(async () => {
      setCheckingKeyword(keyword);

      try {
        const exists = await userService.checkUserExist(keyword);

        if (cancelled) return;

        setSearchResult({
          keyword,
          username: exists ? keyword : null,
          error: exists ? "" : "Không tìm thấy tài khoản.",
        });
      } catch {
        if (!cancelled) {
          setSearchResult({
            keyword,
            username: null,
            error: "Không thể tìm kiếm người dùng.",
          });
        }
      } finally {
        if (!cancelled) {
          setCheckingKeyword("");
        }
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [keyword, existingChat, groupMode]);

  // Tạo Chat cho tài khoản tìm thấy.
  const foundUserChat: Chat | null = foundUser ? {
        id: foundUser,
        name: foundUser,
        avatar: foundUser.slice(0, 2).toUpperCase(),
        avatarColor: "#459688",
        lastMessage: "Bắt đầu cuộc trò chuyện",
        time: "",
        kind: "people",
      }
      : null;

  // Mở cuộc trò chuyện với tài khoản vừa tìm thấy.
  const handleOpenFoundUser = () => {
    if (!foundUserChat) return;

    onSearchUser(foundUserChat.name);
    setSearchResult(null);
  };

  return (
      <section className="chat-list-panel" aria-label="Danh sách cuộc trò chuyện">
        <header className="chat-list-header">
          <div className="list-title-row">
            <div>
              <h1>{groupMode ? 'Nhóm trò chuyện' : 'Tin nhắn'}</h1>
            </div>

            <div className="lyra-list-actions">
            {onRefresh && <button type="button" className="filter-toggle-button" title="Đồng bộ danh sách" aria-label="Đồng bộ danh sách" disabled={listLoading} onClick={onRefresh}><i className={`bi bi-${listLoading?'hourglass-split':'arrow-clockwise'}`}/></button>}
            <button className="compose-button" aria-label={groupMode ? 'Tạo nhóm mới' : 'Tạo tin nhắn mới'} onClick={onCompose}>
              <i className={`bi bi-${groupMode ? "plus-lg" : "pencil-square"}`}/>
            </button>
            </div>
          </div>
          {listError && <p className="lyra-list-sync-error" role="alert">Không đồng bộ được danh sách. <button type="button" disabled={listLoading} onClick={onRefresh}>Thử lại</button></p>}

          <div className="chat-search-row"><label className="search-box">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m16 16 4 4" />
            </svg>

            <input
                type="text" value={query}
                onChange={(event) =>
                    onQueryChange(event.target.value)
                }
                placeholder={groupMode ? 'Tìm nhóm...' : 'Tìm kiếm cuộc trò chuyện'}
                aria-label={groupMode ? 'Tìm nhóm đã tham gia' : 'Tìm cuộc trò chuyện hoặc username'}
            />

            {query && (
                <button type="button" onClick={() => onQueryChange("")} aria-label="Xóa tìm kiếm">
                  x
                </button>
            )}
          </label><button type="button" className="filter-toggle-button" aria-label={groupMode ? "Sắp xếp nhóm A–Z" : "Lọc tin chưa đọc"} title={groupMode ? "Sắp xếp nhóm A–Z" : "Lọc tin chưa đọc"} aria-pressed={groupMode ? groupSort : filter === "unread"} onClick={() => groupMode ? setGroupSort(v=>!v) : setFilter(current => current === "unread" ? "all" : "unread")}><i className="bi bi-sliders2" /></button></div>

          {groupMode && <div className="chat-filters" role="group" aria-label="Lọc nhóm">{([["all","Tất cả"],["owner","Của tôi"],["non_owner","Đã tham gia"]] as const).map(([id,label])=><button key={id} className={groupFilter===id?"active":""} aria-pressed={groupFilter===id} onClick={()=>onGroupFilterChange?.(id)}>{label}</button>)}</div>}
          {!groupMode && <div className="chat-filters" role="group" aria-label="Lọc cuộc trò chuyện">
            <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Tất cả</button>
            <button className={filter === "people" ? "active" : ""} onClick={() => setFilter("people")}>Cá nhân</button>
            <button className={filter === "group" ? "active" : ""} onClick={() => setFilter("group")}>Nhóm</button>
            <button className={filter === "unread" ? "active" : ""} onClick={() => setFilter("unread")}>Chưa đọc{chats.some(chat => chat.unreadCount||chat.manuallyUnread) ? <span className="filter-dot" /> : null}</button>
          </div>}
        </header>

        <div className="chat-items">
          {filteredChats.map((chat) => (
              <ChatItem
                  key={chat.id}
                  chat={chat}
                  selected={chat.id === selectedId}
                  onSelect={onSelect}
                  preference={custom?.[chat.id]} onCustomize={patch=>onCustomize?.(chat.id,patch)} onUnread={()=>onUnread?.(chat.id)} onRead={()=>onRead?.(chat.id)} onDelete={()=>onDelete?.(chat.id)} onArchive={()=>onArchive?.(chat.id)}
              />
          ))}

          {!groupMode && foundUserChat && (
              <div className="search-result">
                <div className="search-result-label">
                  Kết quả tìm kiếm
                </div>

                <ChatItem
                    key={`search-${foundUserChat.id}`}
                    chat={foundUserChat}
                    selected={false}
                    onSelect={handleOpenFoundUser}
                />
              </div>
          )}

          {!groupMode && keyword && !existingChat && !foundUserChat && filteredChats.length === 0 && (
                  <div className="list-empty">
                    <strong>
                      {searchingUser || checkingKeyword === keyword ? "Đang tìm người dùng..." : searchError || "Đang tìm kiếm..."}
                    </strong>
                  </div>
              )}

          {groupMode && keyword && <div className="search-result" role="status" aria-live="polite">
            <div className="search-result-label">
              {filteredChats.length + matchedGroupNames.length > 0
                ? `Tìm thấy ${filteredChats.length + matchedGroupNames.length} nhóm phù hợp trong danh sách đã tải.`
                : `Không tìm thấy nhóm phù hợp với “${keyword}” trong danh sách đã tải.`}
            </div>
            {matchedGroupNames.map(name=><div key={name} className="list-empty"><strong>{name}</strong><button className="directory-filter" onClick={()=>onJoinSearch?.(name)}>Tham gia</button></div>)}
            {filteredChats.length===0&&matchedGroupNames.length===0&&<div className="list-empty"><span>Danh sách máy chủ hiện không có kết quả. Bạn vẫn có thể thử tham gia nếu biết chính xác tên nhóm.</span><button className="directory-filter" onClick={()=>onJoinSearch?.(keyword)}>Thử tham gia theo tên</button></div>}
          </div>}
          {!groupMode && !keyword && filteredChats.length === 0 && (
              <div className="list-empty">
                <strong>{groupMode ? 'Chưa tham gia nhóm nào' : filter === 'unread' ? 'Bạn đã đọc hết tin nhắn' : 'Chưa có cuộc trò chuyện'}</strong>
              </div>
          )}
        </div>
      </section>
  );
}
