# Hotfix nhóm: thành viên, giao diện và trạng thái gửi

Áp dụng vào AppChat.zip ngày 05/12/2026 đã có hệ thống mã/link mời. Chỉ ghi đè các tệp trong bản vá. Không xóa uploads hay sửa dependencies.

- Excel hàng 11: CHAT_PEOPLE_GET_MES trả data.name/user/chatMess; hàng 13: SEND_CHAT room broadcast cho thành viên online. Thiếu chatMess không được coi là lịch sử rỗng. Bổ sung tương thích có giới hạn với room/data envelope, chatMes/chat/history/messageList và users/members; mọi tin vẫn cần đúng nhóm, type, ID và timestamp. Các dạng mới là giả định tương thích, không phải response đã quan sát trên server thật.
- Tách lỗi roster và lịch sử. Roster hợp lệ từ lần đọc trước được giữ khi phản hồi fallback cùng nhóm thành công nhưng không có roster hợp lệ. Không mang roster qua phản hồi từ chối quyền. Không ghi đè lịch sử đã tải khi thiếu trường.
- Tab Thành viên hiển thị danh sách máy chủ trước, số lượng chỉ xác nhận khi dữ liệu mới hợp lệ. Nếu không có roster, hiển thị tài khoản đang tham gia (theo danh sách nhóm) và người đã gửi tin quan sát được; không coi họ là danh sách thành viên hiện tại. Loại trừ tin cục bộ, bản sao và phòng khác. Không suy đoán vai trò chủ nhóm/admin hoặc online.
- Tab Mời bạn bè chứa mã/link và chọn danh bạ; cập nhật nhãn khi lời mời được đối chiếu với lịch sử. Tab Quản lý chứa thao tác rời nhóm. Header/footer cố định và một vùng cuộn nội dung. Escape đóng hộp thoại. Ẩn nút gọi nhóm chưa có API.
- Cảnh báo đồng bộ lịch sử có nút Thử lại và Chi tiết lỗi. Không ẩn lỗi hoặc tạo lịch sử giả. SEND_CHAT nhóm giảm chờ ACK từ 10s xuống 4s, ghi mã chẩn đoán timeout/incomplete, không gửi lại tự động. Thiếu ACK không có nghĩa là thất bại; không tạo ACK giả.

Kiểm thử tại môi trường Linux Node 22.16: 314/314 test (309 cũ + 5 mới), tsc -b --force và ESLint đều thành công. Vite build bị chặn bởi native binding Rolldown Windows trong ZIP. Không chạy kiểm thử Edge hoặc API giáo viên thật.

## Kiểm thử trên Windows

1. Dừng Vite và media server; ghi đè tệp. `npm.cmd test`, `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd audit`.
2. WebStorm: `dev:full`, Arguments `-- --local-media --port 5174 --strictPort`, Environment `MEDIA_PORT=8788`. Ctrl+F5.
3. Mở nhóm Ăn Uống và conbo1111; mở Thông tin nhóm, kiểm tra Thành viên, Mời bạn bè, Quản lý. Kiểm tra nhóm mới bằng hai tài khoản. Gửi một tin duy nhất, kiểm tra phía nhận, F5 và lịch sử. Không gửi lại tin chưa xác nhận khi chưa xác minh.
4. Nếu vẫn thiếu chatMess/user, nhấn Nhật ký API trên header, chọn Thử lại, chụp các dòng shape và mã chẩn đoán. Hoặc F12 > Network > WS > Messages, chỉ gửi cấu trúc response của CHAT_PEOPLE_GET_MES và GET_ROOM_CHAT_MES, che mọi token, nội dung tin và dữ liệu riêng tư. Cần response thật để xác định trường chính xác hoặc xác nhận backend thiếu dữ liệu.
