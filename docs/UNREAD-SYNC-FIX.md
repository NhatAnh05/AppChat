# Sửa đồng bộ tin nhắn chưa đọc (Unread Sync Fix)

Bản này kế thừa AppChat-main-Personal-Directory-Fix.zip. Không thay đổi endpoint hoặc backend.

- Chụp trạng thái hội thoại hiển thị và focus ngay khi nhận SEND_CHAT thay vì đọc lại khi React thực thi updater.
- Đối chiếu thông báo tin nhắn chưa đọc với ledger để khôi phục badge nếu baseline lịch sử đã ghi nhận ID nhưng chưa đếm. Lưu ID thông báo đã xử lý theo tài khoản, tránh đếm lại sau F5 hoặc khi lịch sử thay ID tạm bằng ID server.
- Không đếm thông báo thành viên, reaction, thông báo đã đọc; không khôi phục badge của hội thoại đang được xem và focus. Đánh dấu đã đọc thủ công đồng thời cập nhật thông báo hội thoại. Giữ badge không bị nút tùy chọn che.
- Không đánh dấu toàn bộ lịch sử cũ là chưa đọc. Nếu không có sự kiện nhận tin hay thông báo chưa đọc, frontend không thể biết trạng thái đọc lịch sử lần đầu. API hiện có không cung cấp read receipt đa thiết bị.

## Kiểm tra
- TypeScript: đạt.
- unreadNotifications + lyraLayoutUnreadUi: 21/21 (6 ca mới).
- Toàn bộ test: 444/447; 3 lỗi trùng với bản trước.
- Chưa xác minh trực tiếp trên server giảng viên bằng hai tài khoản.

## Chạy
Giải nén thư mục mới, `npm ci`, `npm run dev`. Dừng Vite của bản cũ trước khi chạy. Không xóa localStorage vì chứa trạng thái đã đọc và thông báo cũ.

Kiểm tra: TuyetMinh ở màn hình chưa chọn hội thoại, TuanAnh gửi `hihi`; badge hội thoại và menu Tin nhắn tăng 1, tab Chưa đọc có TuanAnh. F5 vẫn giữ badge; mở chat TuanAnh khi tab focus thì badge về 0. Gửi thêm khi đang xem chat không tăng badge; chuyển sang hội thoại khác hoặc tab khác rồi nhận tin thì tăng badge.
