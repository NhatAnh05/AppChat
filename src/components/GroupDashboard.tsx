import { useMemo, useState } from 'react';
import { groupDisplayName, type GroupAliases } from '../services/groupLocalPreferences.ts';
import { makeRoomInviteCode, makeRoomInviteLink } from "../services/groupInvitation.ts";
import { roomChatId } from '../services/roomChatProtocol.ts';
import type { RootState } from '../store/store.ts';
import type { ContactEntry } from '../types/contact.ts';
import {
  normalizeGroupSearch,
  groupOwnership,
  readableGroupError,
} from '../services/groupManagement.ts';

type GroupDashboardProps = {
  groups: ContactEntry[];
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
  groups, groupAliases,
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
  const [leavingRoom, setLeavingRoom] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'error' | 'success' } | null>(null);

  const visibleGroups = useMemo(
    () => groups.filter(g=>[g.name,groupDisplayName(groupAliases,g.id)].some(name=>normalizeGroupSearch(name).includes(normalizeGroupSearch(keyword)))).sort((a,b)=>groupDisplayName(groupAliases,a.id).localeCompare(groupDisplayName(groupAliases,b.id),'vi')*(ascending?1:-1)),
    [groups, groupAliases, keyword, ascending],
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
    if (!confirmRoom || leavingRoom || groupOwnership(currentUserId,historyByChat[roomChatId(confirmRoom)])!=='non_owner') return;
    const name = confirmRoom;
    setLeavingRoom(name);
    setFeedback(null);
    try {
      await onLeave(name);
      setConfirmRoom(null);
      setFeedback({ type: 'success', text: `Bạn đã rời nhóm "${name}".` });
    } catch (error) {
      setFeedback({ type: 'error', text: readableGroupError(error) });
    } finally {
      setLeavingRoom(null);
    }
  };

  return (
    <section className="lyra-group-dashboard" aria-label="Quản lý nhóm trò chuyện">
      <header className="lyra-groups-heading">
<<<<<<< HEAD
        <div className="lyra-section-heading"><i className="bi bi-people"/><div><h1>Quản lý nhóm</h1><p>Tạo nhóm mới, tham gia nhóm hoặc quản lý các nhóm của bạn.</p></div></div>
        <div className="lyra-section-actions"><button className="directory-primary" onClick={onCreate}><i className="bi bi-plus-lg"/> Tạo nhóm</button><button className="directory-filter" onClick={onJoin}>Tham gia</button></div>
      </header>

      <div className="lyra-groups-list-header" hidden={!groups.length}>
=======
        <div>
          <span className="lyra-groups-kicker"><i className="bi bi-people-fill" /> KHÔNG GIAN NHÓM</span>
          <h1>Quản lý nhóm trò chuyện</h1>
          <p>Tạo nhóm mới, tham gia bằng mã, link hoặc tên phòng và quản lý các nhóm bạn đang tham gia.</p>
        </div>
        <span className="lyra-group-count">{groups.length} nhóm</span>
      </header>

      <div className="lyra-groups-action-grid">
        <button type="button" className="lyra-group-feature-card" onClick={onCreate}>
          <span className="lyra-group-feature-icon"><i className="bi bi-plus-lg" /></span>
          <strong>Tạo nhóm mới</strong>
          <span>Đặt tên phòng và chờ máy chủ xác nhận CREATE_ROOM.</span>
          <span className="lyra-group-feature-cta">Tạo nhóm <i className="bi bi-arrow-right" /></span>
        </button>
        <button type="button" className="lyra-group-feature-card join" onClick={onJoin}>
          <span className="lyra-group-feature-icon"><i className="bi bi-box-arrow-in-right" /></span>
          <strong>Tham gia nhóm</strong>
          <span>Dán mã, link hoặc tên phòng được thành viên chia sẻ.</span>
          <span className="lyra-group-feature-cta">Tham gia <i className="bi bi-arrow-right" /></span>
        </button>
      </div>

      <div className="lyra-groups-list-header">
>>>>>>> 2ca783bf427cf3acdb29feb7fcbebb4fd19db3a9
        <div>
          <h2>Nhóm của tôi</h2>
          <p>Chỉ hiển thị nhóm đã xác nhận qua máy chủ.</p>
        </div>
        <button type="button" className="lyra-groups-refresh" onClick={onRefresh} disabled={loading}>
          <i className={`bi bi-${loading ? 'hourglass-split' : 'arrow-clockwise'}`} />
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </div>

      <div className="lyra-groups-toolbar" hidden={!groups.length}>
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
          <strong>{keyword ? 'Không tìm thấy nhóm phù hợp' : 'Bạn chưa có nhóm nào'}</strong>
          <p>{keyword ? 'Hãy thử từ khóa khác.' : 'Tạo nhóm để trò chuyện, chia sẻ và làm việc cùng nhau.'}</p>
          {!keyword && <button type="button" onClick={onCreate}>+ Tạo nhóm ngay</button>}
        </div>
      ) : (
        <div className="lyra-groups-grid">
          {visibleGroups.map(group => {
            const history=historyByChat[roomChatId(group.name)];
            const ownership=groupOwnership(currentUserId,history);
            return (
            <article className="lyra-group-card" key={group.id}>
              <div className="lyra-group-card-main">
                <span className="lyra-group-avatar" aria-hidden="true">{group.initials}</span>
                <div>
                  <h3 title={group.name}>{groupDisplayName(groupAliases,group.id)}</h3>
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
                  <button type="button" className="danger" disabled title="Máy chủ chưa hỗ trợ xóa nhóm"><i className="bi bi-trash3" /> Xóa nhóm</button>
                  <button type="button" disabled title="Máy chủ chưa hỗ trợ chuyển quyền"><i className="bi bi-person-gear" /> Chuyển quyền</button>
                </> : ownership==='unknown' ? <button type="button" disabled={history?.loading} onClick={()=>onCheckRole(group.name)}><i className="bi bi-shield-check" /> {history?.loading?'Đang xác minh...':'Kiểm tra quyền'}</button> : <button type="button" className="danger" onClick={() => { setConfirmRoom(group.name); setFeedback(null); }}>
                  <i className="bi bi-box-arrow-right" /> Rời nhóm
                </button>}
              </div>
              {ownership==='owner' && <p className="lyra-group-action-note">Chỉ trưởng nhóm được xóa nhóm. Máy chủ chưa hỗ trợ xóa hoặc chuyển quyền.</p>}
              {ownership==='unknown' && <p className="lyra-group-action-note">Làm mới quyền trước khi quản lý hoặc rời nhóm.</p>}
            </article>
          );})}
        </div>
      )}

      {confirmRoom && (
        <div className="lyra-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !leavingRoom) setConfirmRoom(null); }}>
          <section className="lyra-modal lyra-group-confirm" role="dialog" aria-modal="true" aria-label="Xác nhận rời nhóm">
            <span className="lyra-group-confirm-icon"><i className="bi bi-box-arrow-right" /></span>
            <h2>Rời nhóm “{confirmRoom}”?</h2>
            <p>Bạn sẽ không còn thấy nhóm trong danh sách khi máy chủ xác nhận rời nhóm. Việc rời nhóm có thể bị từ chối nếu bạn là chủ phòng.</p>
            {feedback?.type === 'error' && <p role="alert" className="lyra-groups-alert error">{feedback.text}</p>}
            <div className="lyra-modal-actions">
              <button type="button" disabled={Boolean(leavingRoom)} onClick={() => setConfirmRoom(null)}>Ở lại nhóm</button>
              <button type="button" className="lyra-confirm-leave-button" disabled={Boolean(leavingRoom)||groupOwnership(currentUserId,historyByChat[roomChatId(confirmRoom)])!=='non_owner'} onClick={() => void confirmLeave()}>
                {leavingRoom ? 'Đang chờ xác nhận...' : 'Xác nhận rời nhóm'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
