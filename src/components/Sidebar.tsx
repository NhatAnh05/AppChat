import {readPreferences} from "../services/userPreferences";
import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../store/store";
import {websocketService, type WebSocketState} from "../services/websocket.ts";

type SidebarProps = {
  activeSection: string;
  unreadCount: number;
  notificationCount?: number;
  onSectionChange: (section: string) => void;
  settingsOpen: boolean;
  onSettingsToggle: () => void;
  onLogout: () => void;
};

const navItems = [
  { label: 'Tin nhắn', icon: 'message', section: 'Tin nhắn' },
  { label: 'Danh bạ', icon: 'users', section: 'Danh bạ' },
  { label: 'Nhóm', icon: 'group', section: 'Nhóm' },
  { label: 'Cuộc gọi', icon: 'phone', section: 'Cuộc gọi' },
  { label: 'Thư mục', icon: 'folder', section: 'Thư mục' },
  { label: 'Yêu thích', icon: 'star', section: 'Yêu thích' },
  { label: 'Lưu trữ', icon: 'archive', section: 'Lưu trữ' },
  { label: 'Thông báo', icon: 'bell', section: 'Thông báo' },
  { label: 'Cài đặt', icon: 'settings', section: 'Cài đặt' },
];

function NavIcon({ name }: { name: string }) {
  if (name === 'message') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-1 2v-5.5A7.5 7.5 0 1 1 20 11.5Z" /></svg>;
  if (name === 'users') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20v-1.5a6.5 6.5 0 0 1 13 0V20M16 5a3.5 3.5 0 0 1 0 6.8M18 14a5 5 0 0 1 3.5 4.8V20" /></svg>;
  if (name === 'group') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 15a5 5 0 0 1 4 5"/></svg>;
  if (name === 'phone') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h4l2 5-2.6 2.3a15 15 0 0 0 4.3 4.3L16 12l5 2v4a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3Z"/></svg>;
  if (name === 'folder') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h7l2 3h9v11H3V6Z"/><path d="M17 12v6m-3-3h6"/></svg>;
  if (name === 'archive') return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/></svg>;
  if (name === 'bell') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>;
  if (name === 'star') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1a1.7 1.7 0 1 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 1 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 1 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 1 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 1 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" /></svg>;
}

export function Sidebar({ activeSection, unreadCount, notificationCount=0, onSectionChange, settingsOpen, onSettingsToggle, onLogout }: SidebarProps) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileActionsRef = useRef<HTMLDivElement>(null);
  const userId = useSelector((state: RootState) => state.auth.userId);
  const [connectionStatus, setConnectionStatus] = useState<WebSocketState>(
      websocketService.getStatus()
  );
  const [savedName, setSavedName] = useState("");
  const displayName = savedName || userId || "Người dùng";

  const [avatarImage, setAvatarImage] = useState(() => { try { return JSON.parse(localStorage.getItem(`lyra-local-profile-${userId}`) || "{}").avatar || ""; } catch { return ""; }});
  useEffect(() => { const update = () => {try {const saved = JSON.parse(localStorage.getItem(`lyra-local-profile-${userId}`) || "{}"); setAvatarImage(saved.avatar || ""); setSavedName(saved.displayName || "");} catch {setAvatarImage("");setSavedName("");}}; update(); window.addEventListener("lyra-profile-update",update); return () => window.removeEventListener("lyra-profile-update",update); }, [userId]);
  const [language,setLanguage]=useState("vi");
  useEffect(()=>{const refresh=()=>setLanguage(readPreferences(userId||"").language);refresh();window.addEventListener("lyra:settings",refresh);return ()=>window.removeEventListener("lyra:settings",refresh);},[userId]);
  const english:Record<string,string>={"Tin nhắn":"Messages","Danh bạ":"Contacts","Nhóm":"Groups","Cuộc gọi":"Calls","Thư mục":"Folders","Yêu thích":"Favorites","Lưu trữ":"Archive","Thông báo":"Notifications","Cài đặt":"Settings"};
  const avatarText = displayName
      .slice(0, 2)
      .toUpperCase();

  useEffect(() => {
    if (!profileMenuOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!profileActionsRef.current?.contains(event.target as Node)) setProfileMenuOpen(false);
    };

    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setProfileMenuOpen(false); };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeOnOutsideClick); document.removeEventListener("keydown", closeOnEscape); };
  }, [profileMenuOpen]);

  useEffect(() => {
    const unsubscribe = websocketService.onStatus((status) => {
      setConnectionStatus(status);
    });

    return unsubscribe;
  }, []);

  return <aside className="sidebar">
    <a className="brand" href="/chat" aria-label="LyraChat"><img className="lyra-logo" src="/lyra-logo.png" alt=""/><span>LyraChat</span></a>
    <nav className="sidebar-nav" aria-label="&#272;i&#7873;u h&#432;&#7899;ng ch&#237;nh">
      {navItems.map((item) => {
        const isSettings = item.icon === 'settings';
        const selected = isSettings ? settingsOpen : !settingsOpen && activeSection === item.section;
        const button = <button className={`nav-item ${selected ? 'is-active' : ''}`} type="button" title={item.label} aria-label={item.label} aria-current={selected ? "page" : undefined} onClick={() => isSettings ? onSettingsToggle() : onSectionChange(item.section)}><NavIcon name={item.icon} /><span>{language==="en"?english[item.label]:item.label}</span>{item.icon === 'bell' && notificationCount>0 && <span className="nav-unread-badge">{notificationCount>99?"99+":notificationCount}</span>}{item.icon === 'message' && unreadCount > 0 && <span className="nav-unread-badge" aria-label={`${unreadCount} tin nhắn chưa đọc`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>;
        return <div key={item.label}>{button}</div>;
      })}
    </nav>
    <div className="user-profile">
      <button type="button" className="profile-avatar lyra-avatar-button" onClick={onSettingsToggle} title="Mở cài đặt tài khoản" aria-label="Mở cài đặt tài khoản">
        {avatarImage ? <img src={avatarImage} alt="Ảnh đại diện" className="lyra-sidebar-avatar-img"/> : avatarText}
        {connectionStatus === "CONNECTED" && <span className="online-dot" />}
      </button>

      <div className="profile-copy" style={{display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", flex: 1, minWidth: 0}}>
        <button type="button" className="lyra-profile-name-button" onClick={onSettingsToggle} title="Xem cài đặt cá nhân">
          <strong>{displayName}</strong>
          <span>{connectionStatus === "CONNECTED" ? "Trực tuyến" : connectionStatus === "CONNECTING" ? "Đang kết nối..." : "Ngoại tuyến"}
          </span>
        </button>

        <div className="profile-actions" ref={profileActionsRef} style={{ flexShrink: 0 }}>
          <button className="more-button" aria-label="Tùy chọn tài khoản" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}>
            <i className="bi bi-three-dots" aria-hidden="true" />
          </button>

          {profileMenuOpen && (
              <div className="profile-menu">
                <button className="lyra-account-menu-item" onClick={() => {setProfileMenuOpen(false); onSettingsToggle();}}><i className="bi bi-person-gear" /> Cài đặt trang cá nhân</button>
                <button className="settings-logout" onClick={() => {setProfileMenuOpen(false);onLogout();}}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M10 17l5-5-5-5M15 12H3m9-8h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7" />
                  </svg>
                  Đăng xuất
                </button>
              </div>
          )}
        </div>
      </div>
    </div>
  </aside>;
}
