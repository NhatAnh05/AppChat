import {readPreferences,savePreferences,type UserPreferences} from "../services/userPreferences";
import {prefs,savePrefs,unlockNoticeSound} from "../services/notificationCenter";
import { useRef, useState, useEffect } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../store/store";

type Theme = "light" | "dark";
type SettingsProps = {theme: Theme; onThemeChange: (theme: Theme) => void; onLogout: () => void; onClose: () => void};
type LocalProfile = {displayName: string; bio: string; avatar: string; cover: string; notifications: boolean; showOnline: boolean; phone: string; email: string; location: string};

export function SettingsDialog({theme, onLogout, onClose}: SettingsProps) {
  const username = useSelector((state: RootState) => state.auth.userId) || "Người dùng";
  const [noticePrefs,setNoticePrefs]=useState(()=>prefs(username));
  const storageKey = `lyra-local-profile-${username}`;
  const [options,setOptions]=useState(()=>readPreferences(username));
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const coverRef=useRef<HTMLInputElement>(null);
  const change=<K extends keyof UserPreferences,>(key:K,value:UserPreferences[K])=>{const next={...options,[key]:value};try{savePreferences(username,next);setOptions(next);}catch{setMessage('Không thể lưu tùy chọn.');}};
  async function loadDevices(kind:"audio"|"video"){try{const stream=await navigator.mediaDevices.getUserMedia({audio:kind==="audio",video:kind==="video"});stream.getTracks().forEach(t=>t.stop());setDevices(await navigator.mediaDevices.enumerateDevices());}catch(e){setMessage(String(e));}}
  useEffect(()=>{void navigator.mediaDevices?.enumerateDevices().then(setDevices).catch(()=>{});},[]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"profile" | "notifications" | "appearance" | "privacy">("profile");
  const [message, setMessage] = useState("");
  const [profile, setProfile] = useState<LocalProfile>(() => {
    let saved: Partial<LocalProfile> = {};
    try {saved = JSON.parse(localStorage.getItem(storageKey) || "{}");} catch { /* ignore bad local data */ }
    return {displayName:saved.displayName || username, bio:saved.bio || "", avatar:saved.avatar || "", cover:saved.cover || "", notifications:saved.notifications ?? true, showOnline:saved.showOnline ?? true, phone:saved.phone || "", email:saved.email || "", location:saved.location || ""};
  });
  function update<K extends keyof LocalProfile>(key: K, value: LocalProfile[K]) {setProfile(previous => ({...previous, [key]:value}));setMessage("");}
  function save() {
    if(profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)){setMessage("Email không hợp lệ.");return;}
    if(profile.phone && !/^[+\d ()-]{7,20}$/.test(profile.phone)){setMessage("Số điện thoại không hợp lệ.");return;}
    try {localStorage.setItem(storageKey, JSON.stringify(profile));window.dispatchEvent(new Event("lyra-profile-update"));setMessage("Đã lưu thông tin trên trình duyệt này.");}
    catch {setMessage("Không đủ dung lượng để lưu. Hãy chọn ảnh nhỏ hơn.");}
  }
  async function enableDesktopNotifications() {
    if (typeof Notification === 'undefined') { setMessage('Trình duyệt không hỗ trợ thông báo hệ thống.'); return; }
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        update('notifications', true);
        setMessage('Trình duyệt đã cấp quyền. Hãy bấm Lưu thay đổi để bật thông báo.');
      } else setMessage('Trình duyệt chưa cấp quyền thông báo. Có thể đổi quyền trong phần cài đặt trang web.');
    } catch {setMessage('Không thể yêu cầu quyền thông báo trên thiết bị này.');}
  }
  async function chooseAvatar(file?: File, field: "avatar"|"cover"="avatar") {
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)) {setMessage("Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF.");return;}
    if (file.size > 1_500_000) {setMessage("Ảnh quá lớn. Vui lòng chọn ảnh dưới 1,5 MB.");return;}
    const reader = new FileReader();
    reader.onload = () => {if (typeof reader.result === 'string') update(field,reader.result);};
    reader.onerror = () => setMessage("Không đọc được ảnh đã chọn.");
    reader.readAsDataURL(file);
  }
  return <section className="lyra-settings-page" aria-label="Cài đặt tài khoản">
    <div className="lyra-settings-top"><div><h1><i className="bi bi-gear"/> Cài đặt</h1><p>Quản lý tài khoản và tùy chỉnh trải nghiệm LyraChat</p></div><button type="button" className="lyra-back-to-chat" onClick={onClose} title="Quay lại tin nhắn" aria-label="Quay lại tin nhắn"><i className="bi bi-arrow-left"/></button></div>
    <div className="lyra-settings-layout">
      <nav className="lyra-settings-menu" aria-label="Danh mục cài đặt">
        {([{id:'profile',icon:'person',title:'Hồ sơ cá nhân',desc:'Thông tin và ảnh đại diện'},{id:'notifications',icon:'bell',title:'Thông báo',desc:'Thông báo tin nhắn'},{id:'appearance',icon:'display',title:'Giao diện',desc:'Chế độ sáng / tối'},{id:'privacy',icon:'shield',title:'Quyền riêng tư',desc:'Tùy chọn tài khoản và trạng thái'}] as const).map(item=><button key={item.id} type="button" className={tab===item.id?'selected':''} aria-pressed={tab===item.id} onClick={()=>{setTab(item.id);setMessage('');}}><i className={`bi bi-${item.icon}`}/><span><strong>{item.title}</strong><small>{item.desc}</small></span><i className="bi bi-chevron-right lyra-settings-chevron"/></button>)}
        <div className="lyra-settings-menu-footer"><button onClick={onLogout}><i className="bi bi-box-arrow-right"/> Đăng xuất</button></div>
      </nav>
      <div className="lyra-settings-content">
        {tab==='profile' && <>
          <div className="lyra-profile-cover" style={profile.cover?{backgroundImage:`url(${profile.cover})`,backgroundSize:'cover',backgroundPosition:'center'}:undefined}><button className="cover-change" onClick={()=>coverRef.current?.click()}>Đổi ảnh bìa</button>{profile.cover&&<button className="cover-change" onClick={()=>update('cover','')}>Xóa ảnh bìa</button>}<input hidden ref={coverRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{void chooseAvatar(e.target.files?.[0],'cover');e.target.value='';}}/></div>
          <div className="lyra-profile-summary"><button type="button" className="lyra-profile-photo" onClick={()=>fileRef.current?.click()} title="Đổi ảnh đại diện">{profile.avatar?<img src={profile.avatar} alt="Ảnh đại diện"/>:<span>{username.slice(0,2).toUpperCase()}</span>}<i className="bi bi-camera-fill"/></button><div><h2>{profile.displayName || username}</h2><p>@{username}</p></div><button type="button" className="lyra-photo-change" onClick={()=>fileRef.current?.click()}><i className="bi bi-camera"/> Đổi ảnh đại diện</button></div>
          <input className="lyra-hidden-upload" ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{void chooseAvatar(e.target.files?.[0]);e.target.value='';}}/>
          <div className="lyra-profile-fields"><h3>Thông tin cơ bản</h3><p>Những thông tin bạn muốn hiển thị trên thiết bị này.</p><div className="lyra-field-grid"><label>Tên hiển thị<input value={profile.displayName} maxLength={40} onChange={e=>update('displayName',e.target.value)} placeholder="Tên hiển thị"/></label><label>Tên đăng nhập<span className="lyra-field-icon right"><input disabled value={username}/><i className="bi bi-lock"/></span></label><label className="full">Giới thiệu bản thân<textarea rows={4} maxLength={200} value={profile.bio} onChange={e=>update('bio',e.target.value)} placeholder="Viết đôi dòng giới thiệu về bạn..."/><small className="lyra-bio-count">{profile.bio.length} / 200</small></label><label>Email liên hệ<span className="lyra-field-icon"><i className="bi bi-envelope"/><input type="email" maxLength={100} value={profile.email} onChange={e=>update('email',e.target.value)} placeholder="email@example.com"/></span></label><label>Số điện thoại<span className="lyra-field-icon"><i className="bi bi-telephone"/><input type="tel" maxLength={20} value={profile.phone} onChange={e=>update('phone',e.target.value)} placeholder="Số điện thoại"/></span></label><label className="full">Khu vực<span className="lyra-field-icon"><i className="bi bi-geo-alt"/><input maxLength={100} value={profile.location} onChange={e=>update('location',e.target.value)} placeholder="Tỉnh / Thành phố"/></span></label></div></div>
        </>}
        {tab==='appearance' && <div className="lyra-settings-card"><h2>Giao diện</h2><p>Lựa chọn chế độ hiển thị phù hợp.</p><div className="lyra-appearance-choices"><button className={`lyra-appearance-choice ${theme==='light'?'selected':''}`} onClick={()=>{change('theme','light');}} ><span className="lyra-theme-mini light"><i/><i/><i/></span><strong><i className="bi bi-sun"/> Chế độ sáng</strong><small>Nền sáng, dễ quan sát</small></button><button className={`lyra-appearance-choice ${theme==='dark'?'selected':''}`} onClick={()=>{change('theme','dark');}} ><span className="lyra-theme-mini dark"><i/><i/><i/></span><strong><i className="bi bi-moon-stars"/> Chế độ tối</strong><small>Dịu mắt khi dùng ban đêm</small></button></div></div>}
        {tab==='appearance' && <div className="lyra-settings-card user-options"><label>Chế độ hệ thống <input type="checkbox" checked={options.theme==='system'} onChange={e=>change('theme',e.target.checked?'system':'light')}/></label><label>Màu chủ đạo <select value={options.accent} onChange={e=>change('accent',e.target.value)}><option value="#17877e">Xanh ngọc</option><option value="#2563eb">Xanh dương</option><option value="#7c3aed">Tím</option><option value="#be185d">Hồng</option></select></label><label>Kích thước chữ <select value={options.font} onChange={e=>change('font',e.target.value as UserPreferences['font'])}><option value="small">Nhỏ</option><option value="normal">Mặc định</option><option value="large">Lớn</option></select></label><label>Ngôn ngữ thanh điều hướng <select value={options.language} onChange={e=>change('language',e.target.value as UserPreferences['language'])}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></label><label>Thu gọn Sidebar <input type="checkbox" checked={options.collapsed} onChange={e=>change('collapsed',e.target.checked)}/></label></div>}
        {tab==='notifications' && <div className="lyra-settings-card"><h2>Thông báo</h2><p>Quản lý thông báo tin nhắn trên trình duyệt này.</p><label className="lyra-preference"><span><strong>Ưu tiên thông báo</strong><small>Thông báo khi nhận tin mới và ứng dụng đang ở nền, chỉ sau khi bạn cấp quyền</small></span><input type="checkbox" checked={profile.notifications} onChange={e=>update('notifications',e.target.checked)}/></label>{([ ["desktop","Thông báo Desktop"],["sound","Âm thanh thông báo"],["dnd","Không làm phiền"]] as const).map(([k,label])=><label key={k} className="lyra-preference"><span>{label}</span><input type="checkbox" checked={noticePrefs[k]} onChange={e=>{const next={...noticePrefs,[k]:e.target.checked};setNoticePrefs(next);savePrefs(username,next);if(k==="sound"&&next.sound)void unlockNoticeSound();}}/></label>)}<button type="button" className="lyra-desktop-permission" onClick={() => {void enableDesktopNotifications();}}><i className="bi bi-bell"/> Cấp quyền thông báo trên thiết bị</button></div>}
        {tab==='notifications' && <div className="lyra-settings-card user-options"><h2>Thiết bị cuộc gọi</h2><button onClick={()=>void loadDevices("audio")}>Cấp quyền microphone</button><button onClick={()=>void loadDevices("video")}>Cấp quyền camera</button>{(['microphone','camera'] as const).map(k=><label key={k}>{k==='microphone'?'Microphone':'Camera'}<select value={options[k]} onChange={e=>change(k,e.target.value)}><option value="">Mặc định hệ thống</option>{devices.filter(d=>d.kind===(k==='microphone'?'audioinput':'videoinput')&&d.deviceId).map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||`Thiết bị ${i+1}`}</option>)}</select></label>)}</div>}
        {tab==='privacy' && <div className="lyra-settings-card"><h2>Quyền riêng tư</h2><p>Tùy chọn cục bộ, chưa được máy chủ áp dụng.</p><label className="lyra-preference"><span><strong>Hiển thị trạng thái trực tuyến</strong><small>Chỉ lưu tùy chọn, chưa thay đổi trạng thái trên server</small></span><input type="checkbox" checked={profile.showOnline} onChange={e=>update('showOnline',e.target.checked)}/></label></div>}
        {tab!=='appearance' && <div className="lyra-settings-bottom"><p className="lyra-settings-local-note"><i className="bi bi-info-circle" aria-hidden="true"/><span>Thông tin và ảnh đại diện chỉ được lưu tại trình duyệt này, chưa cập nhật lên API của thầy hoặc thiết bị khác.</span></p><div>{message && <span role="status">{message}</span>}<button className="lyra-settings-save" disabled={!profile.displayName.trim()} onClick={save}><i className="bi bi-check2-circle"/> Lưu thay đổi</button></div></div>}
      </div>
    </div>
  </section>;
}
