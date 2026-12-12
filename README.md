# LyraChat — Hybrid Media cá nhân và nhóm (Base64 + WebRTC DataChannel)

**Hướng dẫn hiện hành:** `npm ci` rồi `npm run dev`. Không cần chạy media server cho tệp mới. Xem [docs/HYBRID-MEDIA.md](docs/HYBRID-MEDIA.md). Các hướng dẫn media HTTP bên dưới là tài liệu lịch sử; nếu cần đọc tệp localhost cũ, sử dụng `npm run dev:legacy-media`.

# LyraChat – React + TypeScript + WebSocket

Ứng dụng chat cá nhân và nhóm sử dụng API WebSocket do giảng viên cung cấp. Frontend là React + Redux Toolkit + Vite; media server là Node.js chạy cục bộ. Repo này **không chứa backend chat**.

## Khởi chạy trên WebStorm (Windows)

**Bản hiện hành:** `npm run dev` chỉ chạy Vite, không cần media server. Xem [docs/HYBRID-MEDIA.md](docs/HYBRID-MEDIA.md). Dừng bản cũ trước khi chạy source mới.

1. Giải nén dự án, mở **thư mục chứa `package.json`** bằng WebStorm.
2. Cài Node.js 22.12+ (khuyên dùng Node 22 LTS) và kiểm tra `node -v`, `npm -v`.
3. Trong Terminal chạy `npm ci` để cài theo `package-lock.json`.
4. Chạy `npm run dev` để khởi động Vite. Tệp mới dùng Base64 hoặc WebRTC, không cần media server. Dùng các tài khoản test được giảng viên cho phép; cả người gửi và nhận cần dùng phiên bản này.
5. Mở `http://localhost:5173/chat` (nếu dùng --port khác, dùng cổng được in ra; nếu cổng 5173 đang bận, dừng phiên Vite cũ trước).

Các lệnh khác:

| Lệnh | Tác dụng |
|---|---|
| `npm test` | Chạy các bài test tự động với WebSocket giả lập |
| `npm run test:realtime:mock` | Chạy riêng các test lịch sử và gửi/nhận giả lập |
| `npm run build` | Kiểm tra TypeScript và build Vite |
| `npm run lint` | Kiểm tra ESLint |
| `npm run dev` / `npm run dev:media` | Vite + Hybrid Media cá nhân/nhóm |
| `npm run test:hybrid` | Kiểm thử Hybrid cá nhân và nhóm bằng mock |
| `npm run dev:legacy-media` | Media HTTP localhost cũ, chỉ dùng tài khoản test |
| `npm run dev:gateway` | Bí danh Vite (Hybrid); không cần gateway cho tệp mới |
| `npm run test:media` | Kiểm thử hồi quy media |
| `npm run media` | Chạy riêng media server |
| `npm run test:realtime:live` | Thử gửi tin hai chiều trên server thật bằng hai tài khoản test |
| `npm run test:history:live` | Kiểm tra lịch sử trên server thật (chỉ đọc) |

## API và phiên đăng nhập

- WebSocket mặc định: `wss://chat.longapp.io.vn/chat/chat`; cố định trong source.
- Lịch sử chat 1-1 gửi `GET_PEOPLE_CHAT_MES`; lịch sử nhóm gửi `GET_ROOM_CHAT_MES` theo `chat_API.xlsx`. `CHAT_PEOPLE_GET_MES` chỉ được giữ làm event tương thích dự phòng cho máy chủ dùng giao thức cũ.
- Không có request ID cho lịch sử hoặc ACK gửi tin. Các yêu cầu được tuần tự hóa để hạn chế ghép nhầm, nhưng phản hồi muộn từ server vẫn là giới hạn giao thức.
- Mã `RE_LOGIN_CODE` được lưu trong `sessionStorage` theo tab, không còn lưu trong Redux hoặc `localStorage`. Frontend vẫn có nguy cơ XSS; khi triển khai công khai cần chính sách CSP và kiểm tra an toàn phụ thuộc.
- Server giảng viên lưu tin nhắn và metadata tệp lớn; tệp lớn truyền trực tiếp giữa các trình duyệt. Chỉ tệp Base64 nhỏ nằm trong lịch sử server.

## Kiểm tra gửi/nhận bằng hai tài khoản test

Mở hai cửa sổ trình duyệt (một thường và một ẩn danh), đăng nhập hai tài khoản khác nhau. A gửi B, B trả lời A, tải lại hai trang để kiểm tra lịch sử; thử tin có emoji, chat nhóm, mất mạng và đăng nhập lại. Chi tiết xem `docs/GIAI_DOAN_1_KHAC_PHUC.md`.

Để chạy script kiểm tra trực tiếp API mà **không sử dụng giao diện**, thiết lập bốn biến môi trường tại Terminal trước khi chạy `npm run test:realtime:live`:

```powershell
$env:CHAT_TEST_USER_A = "tai_khoan_A"
$env:CHAT_TEST_PASS_A = "mat_khau_A"
$env:CHAT_TEST_USER_B = "tai_khoan_B"
$env:CHAT_TEST_PASS_B = "mat_khau_B"
npm run test:realtime:live
```

Chỉ dùng tài khoản test được phép sử dụng. Không commit mật khẩu hoặc file `.env` chứa bí mật vào Git. Lệnh này sẽ thực sự gửi hai tin kiểm tra.

## Giai đoạn 2 – Tìm kiếm, lưu, chuyển tiếp và thư viện tin nhắn

Bản source này **đã gộp Giai đoạn 1 và Giai đoạn 2**, không cần cài thêm thư viện.

- Thanh tiện ích ở đầu cửa sổ chat: **Tin nhắn**, **Đã lưu**, **Ảnh & tệp**, **Chọn nhiều**.
- Tìm theo nội dung hoặc người gửi (hỗ trợ không dấu) trong lịch sử đã tải.
- Bookmark tin nhắn, chọn nhiều tin để sao chép hoặc chuyển tiếp tối đa 10 tin.
- Thư viện ảnh/GIF/video/tệp đã tải; có nút xem tin gốc và mở file.
- Bản nháp lưu theo từng tài khoản và hội thoại trên trình duyệt; hỗ trợ dán và kéo thả media.
- Chuyển tiếp tiếp tục dùng `SEND_CHAT`, **không bổ sung API giả**.

Xem hướng dẫn thử nghiệm và giới hạn: [docs/GIAI_DOAN_2_TIEN_ICH_TIN_NHAN.md](docs/GIAI_DOAN_2_TIEN_ICH_TIN_NHAN.md).

## Nâng cấp Giai đoạn 3–5 và sửa lỗi lịch sử

Xem [`docs/GIAI_DOAN_3_4_5_KHAC_PHUC.md`](docs/GIAI_DOAN_3_4_5_KHAC_PHUC.md) để biết các thay đổi, hướng dẫn chạy WebStorm và checklist test với hai tài khoản. Khi server báo `ACTION_NOT_EXIT`, frontend chỉ thử một tên event lịch sử dự phòng và dừng thử tự động nếu không hỗ trợ; chức năng lịch sử vẫn phụ thuộc máy chủ.

## Chế độ Server Only
Không còn Local Demo hoặc SQLite. `npm run dev:teacher` là bí danh của `npm run dev`. `npm run dev:full` dành cho gateway media riêng đã cấu hình; `npm run dev:media` mở media sandbox riêng trên localhost. Cả hai không chạy backend chat. Dữ liệu demo cũ không được chuyển lên server.

## Bản vá 4 lỗi đầu

Xem [docs/HOTFIX-4-LOI.md](docs/HOTFIX-4-LOI.md) để biết cách chạy media, phạm vi bảo mật, kiểm thử ACK, lịch sử và thông báo.
