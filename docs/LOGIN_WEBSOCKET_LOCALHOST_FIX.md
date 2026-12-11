# Khắc phục đăng nhập WebSocket khi chạy localhost

## Cách kết nối

Frontend dùng trực tiếp WebSocket API thật tại `wss://chat.longapp.io.vn/chat/chat`, không tạo WebSocket giả cho localhost và không chuyển LOGIN qua REST API. Vì vậy URL frontend `http://localhost:5173/login` và website đã deploy đều dùng cùng endpoint WSS.

`VITE_CHAT_WS_URL` chỉ dùng để ghi đè endpoint khi backend thay đổi. Mặc định source đã dùng endpoint WSS nêu trên. Có thể tạo `.env.local` tại thư mục gốc:

```dotenv
VITE_CHAT_WS_URL=wss://chat.longapp.io.vn/chat/chat
```

Sau khi thay đổi `.env.local`, phải khởi động lại Vite.

## Sửa nhận phản hồi LOGIN

Bộ đọc phản hồi LOGIN chấp nhận hai dạng server response: event `LOGIN` ở cấp ngoài hoặc nằm trong thuộc tính `data` của envelope. Request không thay đổi giao thức:

```json
{"action":"onchat","data":{"event":"LOGIN","data":{"user":"<username>","pass":"<password>"}}}
```

Khi nhận `LOGIN success` kèm `data.RE_LOGIN_CODE`, chính socket đó được chuyển sang `websocketService` và tái sử dụng cho các API chat. Không tạo socket thứ hai sau khi đăng nhập thành công.

## Kiểm tra trên localhost

1. Chạy `npm run dev -- --host 127.0.0.1 --port 5173` hoặc lệnh dev hiện tại của dự án.
2. Mở `http://localhost:5173/login`.
3. Trong DevTools → Network → WS, kiểm tra kết nối tới `wss://chat.longapp.io.vn/chat/chat`.
4. Kiểm tra frame gửi `LOGIN`, phản hồi `LOGIN success` có `RE_LOGIN_CODE`, sau đó các API tiếp theo như `GET_USER_LIST` đi trên cùng WebSocket.

## Giới hạn phụ thuộc backend

Nếu WebSocket bị đóng ngay trong lúc handshake, trước khi trình duyệt phát `open`, hoặc backend từ chối Origin của trang `http://localhost:5173`, frontend không thể tự cho phép Origin đó. Khi ấy máy chủ WebSocket/reverse proxy phải cho phép Origin localhost và xác nhận chứng chỉ TLS hợp lệ. Cần xem Network → WS → Headers/Frames để phân biệt trường hợp này với việc client không đọc được response LOGIN.
