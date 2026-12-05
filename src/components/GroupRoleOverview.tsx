/** Read-only administration controls until the authoritative server implements mutations. */
export default function GroupRoleOverview({owner,reportedOwner,ownership,loading,onRefresh}:{owner?:string;reportedOwner?:string;ownership:'owner'|'non_owner'|'unknown';loading:boolean;onRefresh:()=>void}) {
    const name=owner??reportedOwner;
    return <section className="lyra-role-overview" aria-label="Quản trị nhóm">
        <div className="lyra-group-admin-head">
            <span className="lyra-group-admin-icon"><i className="bi bi-shield-check" /></span>
            <div><h3>{ownership==='owner'?'Bạn là trưởng nhóm':ownership==='non_owner'?'Bạn đang tham gia nhóm':'Chưa xác minh quyền quản trị'}</h3>
                <p>{loading?'Đang cập nhật…':name?`Trưởng nhóm: ${name}`:'Chưa nhận được thông tin trưởng nhóm.'}</p></div>
            <button type="button" className="lyra-group-admin-refresh" disabled={loading} onClick={onRefresh} aria-label="Làm mới quyền"><i className="bi bi-arrow-clockwise" /></button>
        </div>
        {!owner && reportedOwner && <p className="lyra-small-note">Tên trưởng nhóm do máy chủ cung cấp; danh sách thành viên chưa đối chiếu được.</p>}
        {ownership==='owner' ? <>
            <h4>Quản trị thành viên</h4>
            <div className="lyra-group-admin-actions">
                {[['person-gear','Phân quyền thành viên','Cấp hoặc thu hồi chức vụ'],['person-check','Duyệt thành viên','Xử lý yêu cầu tham gia'],['shield-lock','Chế độ duyệt','Bật hoặc tắt phê duyệt'],['person-dash','Loại thành viên','Quản lý thành viên cấp thấp hơn']].map(([icon,title,detail])=><button key={title} type="button" disabled><i className={`bi bi-${icon}`} /><span><strong>{title}</strong><small>{detail}</small></span><i className="bi bi-lock" /></button>)}
            </div>
            <h4>Khu vực quản lý nâng cao</h4>
            <div className="lyra-group-admin-actions">
                <button type="button" disabled><i className="bi bi-arrow-left-right"/><span><strong>Chuyển quyền trưởng nhóm</strong><small>Chọn người kế nhiệm trước khi rời</small></span><i className="bi bi-lock"/></button>
                <button type="button" className="danger" disabled><i className="bi bi-trash3"/><span><strong>Xóa nhóm</strong><small>Xóa toàn bộ nhóm trên máy chủ</small></span><i className="bi bi-lock"/></button>
            </div>
            <p className="lyra-small-note">Các nút đang khóa vì máy chủ giảng viên chưa cung cấp API quản trị. Không có dữ liệu nào bị xóa.</p>
        </> : <p className="lyra-small-note">Máy chủ chưa cung cấp chức vụ đồng trưởng, phó nhóm hoặc API thay đổi quyền. Không tự gán chức vụ.</p>}
    </section>;
}
