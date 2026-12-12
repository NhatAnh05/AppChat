/** Role summary based on the server snapshot; no placeholder admin actions. */
export default function GroupRoleOverview({owner,reportedOwner,ownership,loading,onRefresh}:{owner?:string;reportedOwner?:string;ownership:'owner'|'non_owner'|'unknown';loading:boolean;onRefresh:()=>void}) {
    const name=owner??reportedOwner;
    return <section className="lyra-role-overview" aria-label="Quản trị nhóm">
        <div className="lyra-group-admin-head"><span className="lyra-group-admin-icon"><i className="bi bi-shield-check" /></span><div><h3>{ownership==='owner'?'Bạn là trưởng nhóm':ownership==='non_owner'?'Bạn là thành viên':'Chưa xác minh quyền quản trị'}</h3><p>{loading?'Đang cập nhật…':name?`Trưởng nhóm: ${name}`:'Chưa nhận được thông tin trưởng nhóm.'}</p></div><button type="button" className="lyra-group-admin-refresh" disabled={loading} onClick={onRefresh} aria-label="Làm mới quyền"><i className="bi bi-arrow-clockwise" /></button></div>
        <p className="lyra-small-note">{ownership==='owner'?'Trưởng nhóm có quyền giải tán nhóm, không rời nhóm như thành viên.':ownership==='non_owner'?'Thành viên chỉ có quyền rời nhóm, không được giải tán.':'Cần máy chủ xác nhận thành viên và trưởng nhóm trước khi quản lý.'}</p>
    </section>;
}
