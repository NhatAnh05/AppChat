import { roomAccessDenied, roomAccessUnverified } from '../services/roomAccessState.ts';
import { verifiedGroupRole, hasVerifiedGroupMembership, matchesGroupFilter, type GroupFilter } from '../services/groupMembershipEvents.ts';
import { useMemo, useState } from 'react';
import { groupDisplayName, type GroupAliases } from '../services/groupLocalPreferences.ts';
import { makeRoomInviteCode, makeRoomInviteLink } from "../services/groupInvitation.ts";
import { roomChatId } from '../services/roomChatProtocol.ts';
import type { RootState } from '../store/store.ts';
import type { ContactEntry } from '../types/contact.ts';
import {
  normalizeGroupSearch,
  readableGroupError,
} from '../services/groupManagement.ts';

type GroupDashboardProps = {
  groups: ContactEntry[];
  groupFilter: GroupFilter;
  onGroupFilterChange:(filter:GroupFilter)=>void;
  canDisband:boolean;
  onDisband:(name:string)=>Promise<void>;
  groupAliases: GroupAliases;
  currentUserId: string;
  historyByChat: RootState['messages']['historyByChat'];
  onCheckRole: (name:string)=>void;
  loading: boolean;
  error: string | null;
  onCreate: () => void;
  onJoin: () => void;
  onOpen: (group: ContactEntry) => void;
  onRefresh: () => void;
  onLeave: (name: string) => Promise<void>;
};

/**
 * Trang quản lý nhóm: chỉ danh sách nhóm đã được API trả về / xác nhận.
 * Mọi nút rời nhóm đều phải chờ OUT_ROOM thành công trước khi cập nhật giao diện.
 */
export function GroupDashboard({
  groups, groupAliases, groupFilter, onGroupFilterChange, canDisband,onDisband,
  currentUserId, historyByChat, onCheckRole,
  loading,
  error,
  onCreate,
  onJoin,
  onOpen,
  onRefresh,
  onLeave,
}: GroupDashboardProps) {
  const [keyword, setKeyword] = useState('');
  const [ascending, setAscending] = useState(true);
  const [confirmRoom, setConfirmRoom] = useState<string | null>(null);
  const [confirmAction,setConfirmAction]=useState<"leave"|"disband">("leave");
  const [leavingRoom, setLeavingRoom] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'error' | 'success' } | null>(null);

  const visibleGroups = useMemo(
    () => groups.filter(g=>!roomAccessDenied(g.name)&&!roomAccessUnverified(g.name)&&hasVerifiedGroupMembership(historyByChat[roomChatId(g.name)],currentUserId)&&matchesGroupFilter((roomAccessDenied(g.name)||roomAccessUnverified(g.name)?'unknown':verifiedGroupRole(historyByChat[roomChatId(g.name)],currentUserId)),groupFilter)&&[g.name,groupDisplayName(groupAliases,g.id)].some(name=>normalizeGroupSearch(name).includes(normalizeGroupSearch(keyword)))).sort((a,b)=>groupDisplayName(groupAliases,a.id).localeCompare(groupDisplayName(groupAliases,b.id),'vi')*(ascending?1:-1)),
    [groups, groupAliases, keyword, ascending,historyByChat,currentUserId,groupFilter],
  );

  const copyRoom = async (roomName: string, kind: "code" | "link") => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Trình duyệt chưa hỗ trợ sao chép tự động.');
      }
      await navigator.clipboard.writeText(kind === "code" ? makeRoomInviteCode(roomName) : makeRoomInviteLink(roomName, window.location.origin));
      setFeedback({ type: 'success', text: `Đã sao chép mã/liên kết mời nhóm "${roomName}".` });
    } catch (error) {
      setFeedback({ type: 'error', text: readableGroupError(error) });
    }
  };

  const confirmLeave = async () => {
    if (!confirmRoom || leavingRoom || roomAccessDenied(confirmRoom)||roomAccessUnverified(confirmRoom)|| verifiedGroupRole(historyByChat[roomChatId(confirmRoom)],currentUserId)!==(confirmAction==='disband'?'owner':'non_owner') || (confirmAction==='disband'&&!canDisband)) return;
    const name = confirmRoom;
    setLeavingRoom(name);
    setFeedback(null);
    try {
      if(confirmAction==='disband')await onDisband(name);else await onLeave(name);
      setConfirmRoom(null);
      setFeedback({ type: 'success', text: confirmAction==='disband'?`Đã giải tán nhóm "${name}" trong LyraChat.`:`Bạn đã rời nhóm "${name}".` });
    } catch (error) {
      setFeedback({ type: 'error', text: readableGroupError(error) });
    } finally {
      setLeavingRoom(null);
    }
  };

  return (
    <section className="lyra-group-dashboard" aria-label="Quản lý nhóm trò chuyện">
      <header className="lyra-groups-heading">
        <div className="lyra-section-heading"><i className="bi bi-people"/><div><h1>Quản lý nhóm</h1><p>Tạo nhóm mới, tham gia nhóm hoặc quản lý các nhóm của bạn.</p></div></div>
        <div className="lyra-section-actions"><button className="directory-primary" onClick={onCreate}><i className="bi bi-plus-lg"/> Tạo nhóm</button><button className="directory-filter" onClick={onJoin}>Tham gia</button></div>
      </header>

      <div className="lyra-groups-list-header">
        <div>
          <h2>{groupFilter==='owner'?'Nhóm của tôi':groupFilter==='non_owner'?'Nhóm đã tham gia':'Tất cả nhóm'}</h2>
          <p>Chỉ hiển thị nhóm đã xác nhận qua máy chủ.</p>
        </div>
        <button type="button" className="lyra-groups-refresh" onClick={onRefresh} disabled={loading}>
          <i className={`bi bi-${loading ? 'hourglass-split' : 'arrow-clockwise'}`} />
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </div>

      <div className="chat-filters" role="group" aria-label="Phân loại nhóm">{([['all','Tất cả'],['owner','Nhóm của tôi'],['non_owner','Nhóm đã tham gia']] as const).map(([id,label])=><button type="button" key={id} className={groupFilter===id?'active':''} aria-pressed={groupFilter===id} onClick={()=>onGroupFilterChange(id)}>{label} ({groups.filter(g=>!roomAccessDenied(g.name)&&!roomAccessUnverified(g.name)&&hasVerifiedGroupMembership(historyByChat[roomChatId(g.name)],currentUserId)&&matchesGroupFilter((roomAccessDenied(g.name)||roomAccessUnverified(g.name)?'unknown':verifiedGroupRole(historyByChat[roomChatId(g.name)],currentUserId)),id)).length})</button>)}</div>
      <div className="lyra-groups-toolbar">
        <label className="lyra-groups-search">
          <i className="bi bi-search" />
          <input
            aria-label="Tìm kiếm nhóm theo tên"
            value={keyword}
            onChange={event => setKeyword(event.target.value)}
            placeholder="Tìm nhóm theo tên..."
          />
          {keyword && <button type="button" aria-label="Xóa tìm kiếm nhóm" onClick={() => setKeyword('')}>×</button>}
        </label>
        <button type="button" className="lyra-groups-sort" onClick={() => setAscending(value => !value)}>
          <i className="bi bi-sort-alpha-down" /> {ascending ? 'A → Z' : 'Z → A'}
        </button>
      </div>

      {error && <p className="lyra-groups-alert" role="alert"><i className="bi bi-exclamation-triangle" /> {error}</p>}
      {feedback && <p className={`lyra-groups-alert ${feedback.type}`} role="status">{feedback.text}</p>}

      {visibleGroups.length === 0 ? (
        <div className="lyra-groups-empty">
          <span className="lyra-section-art"><i className="bi bi-people-fill"/></span>
          <strong>{loading ? 'Đang đồng bộ danh sách nhóm…' : error ? 'Chưa tải được danh sách nhóm' : keyword ? 'Không tìm thấy nhóm phù hợp' : groupFilter==='owner'?'Bạn chưa tạo nhóm nào':groupFilter==='non_owner'?'Bạn chưa tham gia nhóm nào':'Bạn chưa có nhóm nào'}</strong>
          <p>{loading ? 'Đang lấy dữ liệu từ máy chủ.' : error ? 'Hãy nhấn Làm mới để thử lại.' : keyword ? 'Hãy thử từ khóa khác.' : 'Tạo nhóm để trò chuyện, chia sẻ và làm việc cùng nhau.'}</p>
          {!keyword && <button type="button" onClick={onCreate}>+ Tạo nhóm ngay</button>}
        </div>
      ) : (
        <div className="lyra-groups-grid">
          {visibleGroups.map(group => {
            const history=historyByChat[roomChatId(group.name)];
            const ownership=roomAccessDenied(group.name)||roomAccessUnverified(group.name)?'unknown':verifiedGroupRole(history,currentUserId);
            return (
            <article className="lyra-group-card" key={group.id}>
              <div className="lyra-group-card-main">
                <span className="lyra-group-avatar" aria-hidden="true">{group.initials}</span>
                <div>
                  <h3 title={group.name}>{group.name}</h3>{groupDisplayName(groupAliases,group.id)!==group.name&&<small>Biệt danh trên thiết bị: {groupDisplayName(groupAliases,group.id)}</small>}
                  <p><i className={`bi bi-${ownership==='owner'?'crown':'people'}`} /> {ownership==='owner'?'Trưởng nhóm':ownership==='non_owner'?'Nhóm đang tham gia':'Chưa xác minh quyền'}</p>
                </div>
              </div>
              <div className="lyra-group-card-actions">
                <button type="button" className="primary" onClick={() => onOpen(group)}>
                  <i className="bi bi-chat-left-text" /> Mở chat
                </button>
                <button type="button" onClick={() => void copyRoom(group.name,"code")} title="Sao chép mã mời">
                  <i className="bi bi-clipboard" /> Mã mời
                </button>
                <button type="button" onClick={() => void copyRoom(group.name,"link")}><i className="bi bi-link-45deg" /> Link mời</button>
                {ownership==='owner' ? <>
                  <button type="button" className="danger" disabled={!canDisband} title={canDisband?"Giải tán nhóm trong LyraChat":"Máy chủ chưa cung cấp API giải tán nhóm"} onClick={()=>{setConfirmAction('disband');setConfirmRoom(group.name);setFeedback(null);}}><i className="bi bi-trash3" /> Giải tán nhóm</button>
                </> : ownership==='unknown' ? <button type="button" disabled={history?.loading} onClick={()=>onCheckRole(group.name)}><i className="bi bi-shield-check" /> {history?.loading?'Đang xác minh...':'Kiểm tra quyền'}</button> : <button type="button" className="danger" onClick={() => { setConfirmAction('leave');setConfirmRoom(group.name); setFeedback(null); }}>
                  <i className="bi bi-box-arrow-right" /> Rời nhóm
                </button>}
              </div>
              {ownership==='owner' && <p className="lyra-group-action-note">{canDisband?'Chỉ trưởng nhóm được giải tán. Trạng thái đồng bộ qua lịch sử máy chủ.':'Bạn có quyền giải tán nhóm; máy chủ chưa cung cấp API thực thi.'}</p>}
              {ownership==='unknown' && <p className="lyra-group-action-note">Làm mới quyền trước khi quản lý hoặc rời nhóm.</p>}
            </article>
          );})}
        </div>
      )}

      {confirmRoom && (
        <div className="lyra-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !leavingRoom) setConfirmRoom(null); }}>
          <section className="lyra-modal lyra-group-confirm" role="dialog" aria-modal="true" aria-label={confirmAction==='disband'?'Xác nhận giải tán nhóm':'Xác nhận rời nhóm'}>
            <span className="lyra-group-confirm-icon"><i className="bi bi-box-arrow-right" /></span>
            <h2>{confirmAction==='disband'?'Giải tán':'Rời'} nhóm “{confirmRoom}”?</h2>
            <p>{confirmAction==='disband'?'LyraChat sẽ ẩn nhóm và khóa gửi tin sau khi xác nhận sự kiện giải tán. Các thành viên dùng bản mới sẽ đồng bộ trạng thái. API cũ không xóa phòng khỏi máy chủ. Hành động này không thể hoàn tác trong ứng dụng.':'Bạn sẽ không còn thấy nhóm sau khi máy chủ xác nhận rời nhóm. Các thành viên khác không bị ảnh hưởng.'}</p>
            {feedback?.type === 'error' && <p role="alert" className="lyra-groups-alert error">{feedback.text}</p>}
            <div className="lyra-modal-actions">
              <button type="button" disabled={Boolean(leavingRoom)} onClick={() => setConfirmRoom(null)}>Hủy</button>
              <button type="button" className="lyra-confirm-leave-button" disabled={Boolean(leavingRoom)||verifiedGroupRole(historyByChat[roomChatId(confirmRoom)],currentUserId)!==(confirmAction==='disband'?'owner':'non_owner') || (confirmAction==='disband'&&!canDisband)} onClick={() => void confirmLeave()}>
                {leavingRoom ? 'Đang chờ xác nhận...' : confirmAction==='disband'?'Xác nhận giải tán nhóm':'Xác nhận rời nhóm'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
