# Sửa tạo phòng, tham gia phòng, thông báo và gửi tin nhóm

## Phạm vi
- Giữ nguyên API WebSocket giảng viên `wss://chat.longapp.io.vn/chat/chat` và giao diện hiện tại. Không chuyển sang mock/local server, không tự tạo nhóm hoặc xác nhận tin nhắn giả.
- `CREATE_ROOM` / `JOIN_ROOM`: hỗ trợ cả `user/chatMess` và `userList/chatData`, room/data envelope và ID thành viên dạng chuỗi số. Kiểm tra tên phòng và dữ liệu xung đột. Khi ACK success thiếu snapshot hoặc JOIN báo đã tham gia, đọc `GET_USER_LIST` để xác minh membership; không lặp lại mutation và không coi roster/lịch sử thiếu là đã tải.
- Phòng mới được giữ trong danh sách tối đa 60 giây khi danh sách server chưa đồng bộ; phòng vừa rời không xuất hiện lại do snapshot cũ. Khi server xác nhận trạng thái mới hoặc hết khoảng đệm, danh sách server có quyền quyết định. Không giữ membership giả trên localStorage.
- Popup thành công nổi trên workspace; lưu thông báo tạo/tham gia/rời vào Trung tâm thông báo, bộ lọc Nhóm. Mở phòng tự động sau xác nhận. Phòng đã tham gia được mở với thông báo rõ ràng. Lỗi thao tác vẫn hiện trong hộp thoại; nút submit khóa trong khi chờ.
- `SEND_CHAT`: giữ contract `{type:'room',to:roomName,mes:encodedContent}`; chấp nhận echo thiếu status nếu có ID server hợp lệ và khớp người gửi, phòng, nội dung, loại tin; vẫn chống replay và tránh xác nhận nhầm. Không tự resend nếu thiếu ACK. Lịch sử tiếp tục được dùng để đối chiếu. Sửa UUID cho tin nhắn trên HTTP LAN bằng `crypto.getRandomValues` khi thiếu `randomUUID`, tránh composer kẹt ở trạng thái đang gửi.

## Kiểm thử tại môi trường sửa
- TypeScript `tsc -b --force`: đạt.
- `tests/groupMembershipSendRepair.test.mjs`: 9/9 đạt, dùng WebSocket mô phỏng và dữ liệu thử. Kiểm tra create/join, gửi text/emoji, ACK không có status, ACK không đủ dữ liệu, từ chối xác nhận sai, danh sách chậm, thông báo và UUID.
- Toàn bộ Node test: 415/418 đạt. Ba ca thất bại cũng thất bại khi chạy lại trên ZIP gốc: `p2Hotfix1` (regex layout toolbar), `realtimeReplay` (thiếu export `realtimeMessageId`), `teacherOnly` (file demo còn tồn tại).
- ESLint toàn dự án vẫn còn 11 lỗi và 7 cảnh báo ngoài phạm vi sửa, không tuyên bố lint sạch. Vite build trên Linux không chạy được do dependency native Rolldown của ZIP đầu vào dành cho Windows; cần cài dependency đúng hệ điều hành.
- Chưa kiểm thử end-to-end với server giảng viên thật do không có phiên/tài khoản test. Không khẳng định server hỗ trợ tất cả biến thể phản hồi được mô phỏng.

## Chạy trên Windows (WebStorm Terminal)
```powershell
npm ci
npm run dev
```
Mở URL Vite hiển thị. Dùng hai tài khoản khác nhau: A tạo nhóm tên chưa tồn tại; B tham gia; kiểm tra popup, mục Thông báo > Nhóm và danh sách nhóm; A/B gửi qua lại text tiếng Việt và emoji; F5 xác minh lịch sử. Kiểm tra thêm trường hợp nhóm không tồn tại và trùng tên.

Nếu còn lỗi, mở F12 > Network > WS > Messages hoặc Nhật ký API; lấy event/status/cấu trúc data của CREATE_ROOM, JOIN_ROOM, GET_USER_LIST, SEND_CHAT và GET_ROOM_CHAT_MES. Che mật khẩu, mã phiên, tên tài khoản và nội dung riêng tư. Không gửi HAR chưa làm sạch.
