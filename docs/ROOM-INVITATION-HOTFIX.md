# Hotfix lịch sử nhóm và lời mời

Áp dụng lên AppChat.zip có bản ROOM-HISTORY-HOTFIX (300 test). Không thay đổi dependencies, Media Server hoặc cấu hình P0.

## Lịch sử nhóm
- Excel hàng 11 quy định CHAT_PEOPLE_GET_MES trả data.name, user, chatMess. Ảnh thực tế báo thiếu chatMess; chưa có raw response nên chưa xác định tên trường thật.
- Hỗ trợ tên trường tương thích chatMessages/chatMessage/chat_mess/messages và một lớp data bên trong object mang tên phòng. Không chọn giữa nhiều trường xung đột; không tự coi dữ liệu thiếu là [] và không nhận tin nhắn sai phạm vi.
- Nhật ký API có shape(name:string,user:array,...) và kiểu trường lồng; chỉ tên trường cố định và số trường khác, không ghi giá trị.
- Giữ roster đã xác minh từ lần đọc đầu nếu fallback cũng trả thành công đúng phòng nhưng thiếu roster. Không giữ roster từ fallback bị từ chối quyền. Cooldown theo tên nhóm, không ảnh hưởng nhóm khác.
- Dùng snapshot xác nhận CREATE_ROOM/JOIN_ROOM để giữ thành viên và tin nhắn hợp lệ; không đánh dấu đã tải trang lịch sử.

## Lời mời
- Thông tin nhóm có sao chép mã/link và chọn bạn bè để gửi tin riêng. Loại mình, tài khoản trùng và thành viên đã biết. Không tự thêm người vào nhóm. Nếu thiếu roster, không thể biết chắc ai đã là thành viên.
- Mã LYRA-ROOM- chứa tên phòng UTF-8 base64url, không phải token xác thực, không có hạn sử dụng hay khả năng thu hồi riêng. Link /chat?invite=... mở form xác nhận, giữ mã khi qua login/register. Có thể dán mã, URL hoặc tên phòng vào form JOIN_ROOM. Mã không phải bí mật.
- Lời mời là văn bản qua SEND_CHAT cá nhân; thẻ lời mời tạo link trên origin của người nhận. Chỉ xác nhận tin mời khi ACK khớp; nếu không có ACK kiểm tra lịch sử, không tự gửi lại. Link localhost chỉ dùng trên cùng máy; mã dùng được giữa các máy có cùng API nhóm.

## Test
309/309 Node tests, TypeScript và ESLint đạt. Vite build chưa thực hiện được trên Linux do native binding Rolldown dành cho Windows trong ZIP. Chưa kiểm thử UI trên Edge và server giảng viên thật.

## Kiểm tra trên Windows
1. Giải nén các tệp thay đổi vào thư mục dự án, giữ uploads và uploads-local.
2. npm.cmd test; npm.cmd run build; npm.cmd run lint.
3. Chạy cấu hình dev:full-local hiện tại. Vào Ăn Uống, Thử lại, mở Nhật ký API; nếu vẫn lỗi gửi ảnh các dòng shape(...) của hai event, không gửi mật khẩu/mã phiên/nội dung chat.
4. Thử thêm nhóm conbo1111 để kiểm tra lỗi có riêng theo nhóm không. Mời một tài khoản thử nghiệm, mở thẻ lời mời bên nhận và nhấn Tham gia; kiểm tra danh sách nhóm của cả hai.
