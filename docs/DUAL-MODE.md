# LyraChat — hai chế độ
Node.js 24 khuyến nghị. Mở AppChat-main, chạy npm ci một lần.
- npm run dev:demo → http://127.0.0.1:5174, WS 3001, media sandbox 8788, SQLite tự tạo. TuanAnh / 123456 và TuyetMinh / 123456. Dùng cửa sổ thường và ẩn danh.
- Ctrl+C, npm run dev:teacher → http://localhost:5173, WS wss://chat.longapp.io.vn/chat/chat, media mặc định 8787 (cần gateway thật nếu dùng media).
- npm run dev và dev:full cũ vẫn giữ. Không dùng cùng origin/port giữa hai mode. Không chuyển dữ liệu hoặc token giữa hai server. Không dùng demo cho production.
- Local hỗ trợ auth, danh sách, kiểm tra tồn tại/online, chat cá nhân/nhóm, lịch sử, tạo/tham gia/rời nhóm. Media sandbox chỉ dùng file mẫu. Các API chưa mô phỏng trả lỗi; gọi thoại/video và quyền nhóm nâng cao chưa được xác nhận. Server thật giữ nguyên logic frontend của bản (9).
- Kiểm tra F12 Network WS: local 127.0.0.1:3001/chat; teacher chat.longapp.io.vn/chat/chat.
