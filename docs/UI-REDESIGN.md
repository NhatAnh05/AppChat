# Giao diện theo ảnh mẫu
- Source nền: LyraChat-Dual-Mode-Final. Không sửa backend, API, Redux, cấu hình kết nối.
- Header: gọi thoại/video (giữ hành vi hiện có), tìm kiếm, thông tin, menu thêm (API log, presence, thông báo).
- Sidebar, danh sách chat, màu bubble, composer, phân cách ngày theo UTC+7, mobile có nút quay lại.
- Không giả lập typing, seen hoặc cuộc gọi. Trạng thái gửi vẫn lấy từ logic cũ.
- npm ci; npm run dev:demo (5174) hoặc npm run dev:teacher (5173).
- Kiểm tra cú pháp TSX đã qua; chưa build/kiểm thử trình duyệt do thiếu dependency trong cache npm.
