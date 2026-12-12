# Hotfix media HTTP 502 – 12/12/2026

## Nguyên nhân và cách sửa

Bản `LyraChat-Hotfix-4-Loi` trước đó chạy `npm run dev` bằng Vite riêng. Proxy chuyển `/api/media` đến media server trên cổng 8787, nhưng server chưa được khởi động. Màn hình báo HTTP 502 trong bước upload, trước khi gửi `SEND_CHAT`.

- `npm run dev`, `dev:media`, `dev:full`, `dev:teacher` nay đều khởi chạy media server localhost trước; chờ IPC `media-ready` có cổng thực tế rồi mới khởi chạy Vite. Cổng media mặc định tự chọn, tránh xung đột 8787. Nếu tự đặt `MEDIA_PORT`, cổng phải rảnh. Vite dùng strictPort để không vô tình mở bản source cũ trên 5173.
- `scripts/local-media-proxy.ts` chuyển tiếp dữ liệu và Range qua HTTP nội bộ, dùng key ngẫu nhiên theo lần chạy. Chỉ chấp nhận loopback, POST đúng origin, chặn cross-site, bỏ header xác thực giả. Key không xuất hiện trong frontend. Nếu media không khả dụng, trả JSON có hướng dẫn thay vì lỗi proxy khó hiểu.
- Album 20 tệp không bị giới hạn 10 POST/phút trong sandbox (nay 40 POST/phút, 240 GET/phút). Giới hạn production và kiểm tra MIME, kích thước 25 MiB/tệp, 10 upload đồng thời, capability đọc tệp vẫn giữ nguyên.
- Không thay API WebSocket giảng viên, luồng chat, giao diện hay 3 hotfix trước. `npm run dev:gateway` dùng gateway HTTPS riêng nếu được cấu hình. Không mở sandbox ra LAN hoặc Internet.

## Chạy trên WebStorm / Windows

1. Ctrl+C dừng terminal chạy source cũ. Nếu WebStorm đang chạy Run Configuration, nhấn Stop. Không dùng cấu hình chạy Vite riêng.
2. Giải nén ZIP mới, mở đúng thư mục chứa package.json.
3. Node.js 22.12 trở lên. Chạy `npm ci` rồi `npm run dev`. Không cần cấu hình secret hoặc Cloudinary khi thử trên cùng máy.
4. Terminal phải có dòng `LyraChat media: http://127.0.0.1:<cổng>` và `[media] Đã sẵn sàng ... Khởi động Vite...`, sau đó URL Vite. Mở URL của Vite (thường `http://127.0.0.1:5173/chat`) và Ctrl+F5.
5. Mở hai cửa sổ trình duyệt (thường và ẩn danh), cùng URL, đăng nhập hai tài khoản test. Gửi JPG, PDF, MP4, WAV, kiểm tra người nhận xem, nghe, tải xuống. Kiểm tra lại sau reload.
6. Có thể mở `/api/media/local/health` trên cùng origin Vite; phải thấy `{"ok":true,"mode":"local-sandbox"}`. Nếu báo lỗi, kiểm tra terminal có khởi động từ package.json mới và đã dừng bản cũ chưa. Nếu cổng Vite 5173 bận, dừng tiến trình cũ hoặc `npm run dev -- --port 5174` và dùng URL mới cho cả hai tài khoản.

## Kiểm thử

- `npm run test:media`: 20/20 đạt, gồm kiểm tra startup thực với Vite entrypoint stub, HTTP server thực, proxy middleware thực, JPG/PDF/MP4/WAV, đọc lại byte, HTTP Range 206, từ chối truy cập sai capability hoặc cross-site, album 20 file và các test bảo mật cũ.
- `npm test`: 364 kết quả, 353 đạt, 9 thất bại, 2 bỏ qua. Chín lỗi còn lại cùng nhóm với baseline hotfix trước (8 dependency, 1 assertion toolbar); không phát sinh test fail mới.
- `npm run build`: TS2688 vì môi trường thiếu `vite/client` và `@types/node`. Không xác nhận full Vite build hoặc trình duyệt. Không có tài khoản test thật để kiểm thử E2E. Các test HTTP không khẳng định đã gửi qua server giảng viên hoặc phát media trên trình duyệt thật.

## Giới hạn

Sandbox chỉ hoạt động cho hai tài khoản test trên cùng máy và cùng origin Vite. Tệp lưu trong `server/uploads-local` (không nằm trong Git hoặc ZIP). Link localhost không hoạt động trên máy người nhận khác. Để gửi qua nhiều máy, cần backend/gateway HTTPS công khai có xác thực và kiểm tra quyền hội thoại; API WebSocket giảng viên hiện không có cơ chế xác thực HTTP media trong source. Không tự ý mở quyền upload/download công khai. Tệp từ bản source cũ không đi kèm ZIP; cần gửi lại nếu đã chuyển thư mục và mất kho tệp cũ.
