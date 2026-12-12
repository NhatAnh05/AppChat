# Khắc phục TestAppChat.docx — 12/12/2026

Bản nền: AppChat-main-Unread-Sync-Fix. Giữ kết nối `wss://chat.longapp.io.vn/chat/chat`. Không thay đổi database/API giảng viên, không tự cấp quyền thành viên.

| Mục | Thay đổi phía frontend | Giới hạn |
|---|---|---|
| 1 | Xác minh `own` ngay cả khi `userList` thiếu chủ phòng; phân biệt chủ phòng và thành viên; chỉ thành viên không phải chủ phòng được rời | API tài liệu hiện có không có thao tác xóa nhóm. Nút xóa vẫn khóa. Cần API xóa nhóm có kiểm tra quyền ở server |
| 2 | Tìm nhóm đã tham gia theo tên/biệt danh có dấu hoặc không dấu; tìm ứng viên từ GET_USER_LIST tách riêng, mở xác nhận tham gia theo tên gốc hoặc mã mời | Không có API tìm kiếm toàn bộ phòng độc lập; kết quả phụ thuộc dữ liệu server công bố |
| 3 | Không gắn handler hai lần vào cùng socket, ổn định ID phát lại theo ID server hoặc tuple có timestamp, hợp nhất với lịch sử; buffer từng nhóm cho tới xác minh | Không thể cam kết exactly-once cho hai event hoàn toàn giống nhau không có ID; backend cần ID/idempotency và kiểm thử hai trình duyệt |
| 4 | Hiển thị lỗi tên rỗng, chỉ khoảng trắng, quá 80 ký tự, ký tự điều khiển, tên tồn tại; 1–80 ký tự là quy tắc giao diện | Server vẫn xác thực riêng |
| 5 | GET_ROOM_CHAT_MES trước JOIN_ROOM; coalesce thao tác đang chạy, không gọi JOIN nếu đã xác nhận thành viên; hạn chế gửi lại sau ACK mâu thuẫn; dedup tên trong roster | Cần UNIQUE(room_id, user_id) và JOIN idempotent để chống trùng đa thiết bị; frontend không sửa dữ liệu DB cũ |
| 6 | Lưu tên ứng viên theo tài khoản để đọc lại sau F5, ưu tiên nhóm đã biết, tiếp tục đọc nhóm khác khi một nhóm lỗi, đồng bộ lại sau thay đổi | Tên ứng viên không xác nhận membership; nhóm chỉ hiện nếu đã xác minh. Thời gian phụ thuộc số nhóm và độ trễ server |
| 7 | Xác minh lại nhóm cũ với own/roster, không loại nhóm chỉ vì snapshot thiếu; không nhận lịch sử/tin realtime mới khi chưa xác minh; không giả thành viên hay báo thành công khi server từ chối | Nếu server trả not a member dù dữ liệu thực là chủ phòng, cần sửa membership DB/API. Người ngoài không được cấp quyền bởi frontend. Server phải kiểm tra mọi history/send/broadcast |
| 8 | Hiển thị metadata tệp, trạng thái đang chờ/nhận và thử lại; quyền P2P được kiểm tra bằng roster/own | <=4 KiB có thể nhúng trong tin; tệp lớn P2P yêu cầu người gửi online trên thiết bị có tệp gốc. Cần kho lưu trữ có kiểm soát quyền để nhận tệp offline |

## Chạy trên Windows/WebStorm

```powershell
npm ci
npm run dev
npm test
npm run build
```

Không chạy demo backend. Dùng hai tài khoản khác nhau trên hai browser profile. Không cần xóa localStorage; tên ứng viên được xác minh lại qua server. Dữ liệu demo SQLite và tệp upload local cũ không đóng gói; giữ mock dùng cho bộ test.

## Kiểm thử thủ công cần thực hiện trên server thật

1. Chủ nhóm cũ/mới: xác minh vai trò, gửi văn bản/emoji/ảnh; đối chiếu own/userList và ACK. Thành viên không phải chủ phòng rời nhóm thử nghiệm; không thử xóa nhóm cần giữ lại.
2. Tìm tên có dấu/không dấu, nhập tên nhóm khác và xác nhận tham gia. Kiểm tra nhóm không tham gia không nằm trong danh sách hội thoại.
3. Hai tài khoản gửi 20 tin, gồm tin giống nhau liên tiếp; đối chiếu ID ở SEND_CHAT và lịch sử; ngắt mạng, nối lại, F5 một lần. Kiểm tra tin chưa đọc.
4. Tên rỗng, toàn dấu cách, 81 ký tự, ký tự điều khiển, tên hợp lệ, tên đã tồn tại.
5. Tham gia cùng nhóm hai lần, nhấn nhanh, F5 và thử lại: không tăng số thành viên nếu server xác nhận đã tham gia.
6. Đăng nhập tài khoản có nhóm cũ, tạo/nhập nhóm mới; kiểm tra danh sách tự cập nhật không cần F5 liên tục.
7. Kiểm tra tài khoản ngoài nhóm không hiển thị nội dung; nếu server broadcast cho người ngoài hoặc từ chối chủ phòng, ghi lại event/status/message (không chia sẻ password/token) để giảng viên sửa backend.
8. Tệp nhỏ và tệp lớn: hai bên online, người nhận offline, người gửi offline, quay lại online, nhận lại, kiểm tra dữ liệu gốc. Không coi metadata là đã tải bytes.

Kiểm thử tại môi trường đóng gói: TypeScript thành công; Vite build chưa chạy được do native binding Rolldown dành cho môi trường khác. Không có tài khoản thử nghiệm thật của giảng viên, không kết luận E2E production đạt.
