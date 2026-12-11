# LyraChat Local Demo + SQLite

## Mục tiêu

Chạy bản demo mà không kết nối `wss://chat.longapp.io.vn/chat/chat`. Script `npm run dev:demo` đặt `VITE_CHAT_WS_URL=ws://127.0.0.1:3001/chat`, chạy WebSocket demo và Vite trên localhost.

## Chạy

1. Cài Node.js 22.13 trở lên.
2. Mở thư mục có `package.json` trong WebStorm.
3. Chạy `npm ci`.
4. Chạy `npm run dev:demo`.
5. Mở `http://localhost:5173`.

Tài khoản mẫu: `TuanAnh` / `123456` và `TuyetMinh` / `123456`. Có thể đăng ký tài khoản demo mới từ giao diện.

## Dữ liệu

SQLite được tạo tự động tại `server/lyra-demo.sqlite` khi chạy lần đầu. Bảng gồm `users`, `sessions`, `messages`, `rooms`, `room_members`. Mật khẩu được băm bằng `scrypt`; không lưu mật khẩu thô. Xóa file SQLite khi muốn reset toàn bộ dữ liệu demo (đóng server trước khi xóa).

## Phạm vi mô phỏng

Đã triển khai giao thức tương thích cho REGISTER, LOGIN, RE_LOGIN, LOGOUT, GET_USER_LIST, SEND_CHAT, CHAT_PEOPLE_GET_MES, GET_PEOPLE_CHAT_MES, GET_ROOM_CHAT_MES, CREATE_ROOM, JOIN_ROOM và OUT_ROOM. Tin nhắn cá nhân/nhóm được lưu SQLite và phát tới các phiên đang kết nối.

Các event khác sẽ trả về lỗi “chưa được mô phỏng trong Local Demo”. Các chức năng cần API riêng như tìm kiếm người dùng nâng cao, upload media, gọi thoại/video, trạng thái typing/seen, lời mời và phân quyền nhóm nâng cao chưa được bảo đảm. Đây là môi trường trình diễn localhost, không phải server production; WebSocket chỉ bind vào 127.0.0.1.
