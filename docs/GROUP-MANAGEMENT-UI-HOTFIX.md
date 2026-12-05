# Quản lý nhóm theo quyền

Áp dụng sau LyraChat-Phan-Quyen-Nhom.zip. Không đổi dependency/lockfile.

- Tab Quản lý: thay mô tả dài bằng thẻ chức vụ, làm mới quyền và danh sách hành động. Chỉ hiển thị nhóm nút quản trị cho tài khoản trùng trường `own` của phòng. Các nút phân quyền, duyệt, kick, chuyển quyền, xóa nhóm đều khóa vì API giảng viên chưa có trong hợp đồng đã cung cấp.
- Dashboard nhóm: hiển thị quyền trưởng nhóm, nút Xóa nhóm và Chuyển quyền (khóa), hoặc Rời nhóm đối với người không phải trưởng nhóm. Nếu chưa có quyền, nhấn Kiểm tra quyền. Không sử dụng OUT_ROOM để xóa nhóm.
- `own` được giữ riêng với chủ nhóm đã đối chiếu roster. Nếu roster thiếu chủ nhóm, chỉ hiển thị metadata máy chủ và ghi chú chưa đối chiếu. Không thêm thành viên giả. Không gán co-owner/deputy nếu API không cung cấp.
- Cả hai đường rời nhóm dùng cùng handler: đọc lại lịch sử/metadata trước OUT_ROOM; chặn trưởng nhóm và trường hợp không xác minh được. Máy chủ vẫn có trách nhiệm kiểm tra quyền tại thời điểm thực thi. Nếu từ chối, không xóa dữ liệu cục bộ. Các rank khác có quyền tự rời khi xác định không phải owner.
- Bộ luật backend tham chiếu đã có leave/transfer/delete. Chưa có endpoint thật để áp dụng; nút Xóa nhóm chưa thể xóa nhóm thật hoặc dữ liệu chung.

Kiểm thử Windows: npm.cmd test; npm.cmd run build; npm.cmd run lint; npm.cmd audit. Mở nhóm Ăn Uống và nhấn Làm mới quyền; xem vai trò ở tab Quản lý và trên Dashboard. Dùng tài khoản không phải owner để kiểm tra OUT_ROOM; không thử trên nhóm cần giữ lại. Kiểm tra F5, đổi tài khoản, nhóm có roster thiếu owner, và màn hình nhỏ. Chưa kiểm thử Edge thật trong môi trường đóng gói.
