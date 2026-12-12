# LyraChat – Hotfix 4 lỗi đầu

## Cách chạy WebStorm

Node.js 22.12+; mở thư mục chứa package.json. Chạy:

```powershell
npm ci
npm run dev:media
```

Mở đúng URL Vite in ra (thường `http://127.0.0.1:5173/chat`), mở thêm cửa sổ ẩn danh trên **cùng máy**, dùng hai tài khoản test được cấp phép. Không chạy `npm run dev` đồng thời (cổng trùng). Không dùng nội dung thật/riêng tư trong sandbox. Để chat văn bản không bật media, dùng `npm run dev`. Không có backend chat demo: WebSocket vẫn là API giảng viên.

## 1. Media

- `dev:media` chạy media server trước Vite, chờ IPC ready; tạo khóa ngẫu nhiên 32 byte cho proxy nội bộ, không đưa khóa vào bundle (`VITE_` chỉ chứa cờ bật/tắt).
- Vite chỉ bind loopback; guard yêu cầu host localhost, origin chính xác khi POST, từ chối cross-site, xóa header do client tự cung cấp. Sandbox lưu riêng `server/uploads-local/`. GET yêu cầu capability ngẫu nhiên theo từng file, hash lưu trong metadata; các route production vẫn yêu cầu gateway HMAC.
- Frontend chọn `/api/media/local/files/...` đúng chế độ; media được chuyển bằng URL/envelope qua `SEND_CHAT` như trước. Các link sandbox chỉ rebase giữa localhost/127.0.0.1 cùng port. Dùng cùng URL Vite để cả hai tab đọc được. Restart giữ file nếu không xóa `server/uploads-local/` và dùng lại cùng port. 25 MiB/tệp; MIME/signature, range streaming video/audio và byte-check WAV giữ nguyên. Ghi âm cần quyền microphone.
- Sandbox không xác thực danh tính tài khoản giảng viên, capability là quyền đọc; tuyệt đối không dùng để triển khai Internet hoặc chia sẻ dữ liệu nhạy cảm. Không có khả năng xem file localhost từ máy khác. Không thay bằng public upload vô danh.
- Khi triển khai nhiều máy: cần một gateway HTTPS thật có auth/membership đáng tin cậy, reverse proxy cùng origin `/api/media/` tới gateway; xem `P0-FIX.md` (HMAC, claims, cookie, ACL). Vite hỗ trợ cấu hình `MEDIA_GATEWAY_URL` khi không ở sandbox. Docker Nginx trả 503 JSON rõ ràng nếu chưa có gateway; đặt reverse proxy phía trước Docker để route `/api/media/` tới gateway thật. Không đưa `MEDIA_GATEWAY_SECRET` vào frontend. Không có API auth media của giảng viên hoặc URL gateway trong source này, nên không thể xác minh luồng upload giữa hai máy. Đường dẫn công khai phải là HTTPS cùng origin. File localhost cũ không tự chuyển sang gateway production.

## 2. ACK SEND_CHAT

- Văn bản, emoji, media envelope, nhóm và tín hiệu cuộc gọi đều dùng chung `enqueueChatSend` theo phiên; loại bỏ gửi tín hiệu trực tiếp ngoài queue.
- Với socket đã có ACK, tín hiệu chờ đúng sender, recipient, content; thiếu ACK thì quarantine như tin bình thường. Với socket chưa chứng minh có ACK, tín hiệu gọi được gửi không chờ ACK (tránh block ICE), không tuyên bố đã nhận. Đánh dấu kênh SEND_CHAT không rõ trạng thái; thao tác tin nhắn tiếp theo phải RE_LOGIN sang socket mới. Tín hiệu quá hạn 30 giây bị bỏ; không tự gửi lại.
- Tránh background seen trên socket chưa có ACK. Tin unconfirmed không phải failed; không tự resend. Giới hạn: server không có request ID/idempotency key; không đảm bảo tuyệt đối trước mọi replay hoặc ACK thiếu ID. Chưa thử cuộc gọi trên server thật, TURN ngoài phạm vi.

## 3. Lịch sử, vị trí và cuộn

- `displayId` là khóa UI độc lập với ID nghiệp vụ/server. Giữ qua optimistic -> ACK -> history, và qua tin unconfirmed được liên kết để hiển thị. `orderAt` giữ thời điểm ban đầu. Không dùng displayId làm ID server cho reaction/recall.
- Sắp xếp có tie-break ổn định; giữ hai tin trùng nội dung có ID khác nhau. Không xác nhận giả từ history. Retry tin failed thay bubble cũ thay vì xóa và chèn mới.
- Cuộn giữ anchor theo displayId và độ lệch trong container; chỉ tự bám cuối khi người dùng đang ở gần cuối. ResizeObserver giữ anchor khi ảnh/video thay đổi chiều cao. Cần thử trên trình duyệt thật để xác nhận hành vi cuộn.

## 4. Tin chưa đọc và thông báo

- Chỉ tự đánh dấu đã đọc khi hội thoại thật sự mở trong Tin nhắn/Nhóm/Yêu thích, tab visible và có focus; không áp dụng khi trang Thông báo, Cài đặt, Danh bạ, Lưu trữ, Thư mục, Cuộc gọi hoặc modal tạo hội thoại/API log đang che.
- Realtime và history dùng cùng quy tắc; không tăng badge cho tin đang xem. Mở hội thoại đánh dấu thông báo tin nhắn liên quan đã đọc, không tự đọc thông báo cuộc gọi/reaction. Không phát thông báo trùng cho realtime được ghép với dòng đã tồn tại. Không có read receipt chính thức từ backend; trạng thái lưu client.

## Checklist kiểm thử thủ công (chưa chạy server thật)

1. A gửi B văn bản tiếng Việt, emoji, 2 tin giống nhau liên tiếp; B trả lời. Reload hai tab, kiểm tra ID không bị trùng.
2. A gửi PNG/JPEG, GIF, MP4, PDF/ZIP, ghi âm; B mở/nghe/tải về. Thử file >25 MiB và file giả MIME. Kiểm tra không gửi nếu upload lỗi.
3. Mở cuộc gọi A–B và gửi tin đồng thời; thử gọi nhóm và ACK chậm/mất mạng. Không tự resend tin unconfirmed.
4. Cuộn lên đọc tin cũ, B gửi thêm; tải trang lịch sử tiếp theo và mở ảnh. Vị trí đọc không nhảy, khi kéo xuống cuối thì tin mới tự bám cuối.
5. A đang xem thông báo/cài đặt, B gửi tin; badge tăng. A mở đúng chat và có focus; badge tin nhắn giảm. B gửi vào chat khác, badge chat khác vẫn giữ. Thử tab nền, mở modal, chuyển hội thoại nhanh.

Kiểm thử trọng điểm:

```powershell
node --experimental-strip-types --test tests/fourFixes.test.mjs tests/stage1TwoWayMessaging.test.mjs tests/lyraLayoutUnreadUi.test.mjs tests/p1Regression.test.mjs tests/p1HotfixMedia.test.mjs tests/p1DevFull.test.mjs
npm test
npm run build
```

## Kết quả kiểm tra trong môi trường chỉnh source

- Baseline: 354 test, 340 đạt, 12 thất bại, 2 bỏ qua.
- Sau sửa: 362 test, 351 đạt, 9 thất bại, 2 bỏ qua. Cả 8 test mới đạt. 8 thất bại do thiếu dependency Redux Toolkit; 1 thất bại là assertion cấu trúc toolbar/bubble đã có từ baseline, nằm ngoài 4 lỗi đang sửa. Hai bài test bỏ qua cũng cần Redux Toolkit.
- Bộ test trọng điểm: 47 test, 46 đạt, 0 thất bại, 1 bỏ qua (Redux Toolkit).
- TypeScript kiểm tra riêng các service sửa đổi: đạt (dùng tsc 5.8.3 và khai báo Vite tối thiểu). Kiểm tra cú pháp 113 tệp TS/TSX: không lỗi. Đây không phải build toàn dự án.
- `npm ci --offline` thiếu cache; `npm ci` không cài được đầy đủ thư viện trong môi trường này. `npm run build` vẫn báo TS2688 do thiếu `vite/client`, `@types/node`. Chưa chạy giao diện Vite/Browser, chưa có hai tài khoản test thật, chưa kiểm tra gateway HTTPS thật. Không khẳng định media đa máy hoặc toàn bộ 4 lỗi đã xác nhận E2E.
