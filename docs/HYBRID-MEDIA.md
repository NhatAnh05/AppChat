# Hybrid Media – Base64 + WebRTC DataChannel

## Chạy
- Node 22.16+ (Vite 8 có thể yêu cầu Node 22.12+ hoặc phiên bản mới hơn), npm ci, npm run dev.
- Mở địa chỉ Vite hiển thị, ví dụ http://localhost:5173/chat. Hai máy có thể mỗi máy chạy Vite localhost, hoặc sử dụng chung frontend đã deploy HTTPS. Cả hai sử dụng bản Hybrid.
- Không cần cấu hình Cloudinary, Firebase, Supabase hay media server. Giữ nguyên wss://chat.longapp.io.vn/chat/chat. Không thay đổi backend của giảng viên.

## Kiến trúc
- Tệp nhỏ tối đa 4096 byte (giảm ngưỡng theo số tệp với album cá nhân và nhóm): encode data URL Base64 có allowlist MIME, truyền trong envelope [[LYRA_MEDIA_V1]] qua SEND_CHAT; có thể đọc lại từ history nếu server lưu nguyên nội dung. Giới hạn 10000 ký tự là giới hạn client hiện hữu, chưa xác minh là giới hạn thật của thầy. Không chia file thành nhiều tin chat hoặc thử tải lớn lên server thầy.
- Tệp lớn tối đa 25 MiB: lưu Blob trong IndexedDB theo tài khoản; SEND_CHAT chứa descriptor (ID, sender, recipient, mime, size, SHA-256) chứ không chứa URL localhost. Người nhận bấm Nhận tệp trực tiếp. Hai đầu trao đổi SDP qua các tín hiệu media-offer/answer/deny sử dụng prefix LYRA_CALL_V1 để các client LyraChat không hiển thị như tin chat. SDP non-trickle, STUN, không có TURN mặc định. Kênh WebRTC ordered, khối 16 KiB, giới hạn bộ đệm, timeout 120 giây, kiểm tra kích thước và SHA-256 trước khi lưu. Tệp không được phép chuyển tiếp sang người khác qua descriptor cũ; tải và chọn lại nếu có quyền.
- Tệp lớn **không được lưu trên server thầy**, chỉ có metadata; sender phải online trên thiết bị/trình duyệt còn file. Sau khi nhận, IndexedDB cho phép mở lại trên thiết bị đó. Xóa dữ liệu trình duyệt, đổi profile/máy, hoặc vượt quota cache 150 MiB (toàn origin, loại bỏ cũ trước) có thể mất file. Không phải E2EE cho tin nhắn Base64; WebRTC có mã hóa đường truyền DTLS.
- Chat nhóm: tệp lớn có descriptor scope=room và tên phòng. SEND_CHAT type=room chỉ gửi một thông báo media cho nhóm; từng người nhận yêu cầu kết nối P2P qua tin tín hiệu cá nhân. Không phát dữ liệu nhị phân vào nhóm. Sender lưu một bản Blob, danh sách thành viên được xác nhận lúc chuẩn bị; khi nhận yêu cầu, chỉ phục vụ người có trong danh sách ban đầu và vẫn có trong roster từ GET_ROOM_CHAT_MES thành công. Thiếu roster hợp lệ thì từ chối, không dùng người gửi tin lịch sử làm bằng chứng. Sender và receiver đều phải còn trong nhóm. Thành viên mới không được nhận tệp P2P cũ; người đã tải xuống vẫn giữ bản sao. Tối đa 3 lượt truyền đồng thời mỗi sender, lượt khác có thể thử lại. Không giới hạn số thành viên nhóm ở mức 3.
- Album tối đa 20 tệp, mỗi tệp tối đa 25 MiB, tổng dung lượng gốc 100 MiB; envelope vẫn phải dưới 10000 ký tự, có thể phải chia album. Cache 150 MiB toàn origin có thể loại bỏ các tệp cũ. Gửi P2P không đảm bảo qua mọi NAT/firewall; TURN cần triển khai/cấu hình riêng nếu cần.
- Media server cũ được giữ lại để tương thích (dev:legacy-media), không khởi chạy mặc định, không sử dụng trong uploadMedia mới.

## Kiểm tra thực tế
1. Hai tài khoản được thầy cho phép, trên hai máy hoặc profile trình duyệt riêng. Đăng nhập đồng thời, gửi văn bản trước.
2. Gửi file TXT rất nhỏ (dưới 4 KiB); nhận và tải lại sau F5. Dùng thử ảnh cực nhỏ, nếu vượt 4 KiB sẽ dùng P2P.
3. Gửi JPG 120 KiB, PDF 100 KiB, MP4 1 MiB, ghi âm WAV. Ở phía nhận bấm Nhận tệp trực tiếp; kiểm tra tiến độ, mở/phát/tải gốc. Giữ sender online.
4. Refresh receiver, mở lại tệp đã nhận; thử sender offline trước khi nhận để kiểm tra thông báo timeout, rồi online và thử lại.
5. Kiểm tra qua hai mạng khác nhau; nếu NAT/firewall chặn P2P, thử cùng LAN. Không suy ra kết nối xuyên mạng đã được xác minh nếu chỉ thử cùng máy.
6. npm run test:hybrid để kiểm tra codec, descriptor, bảo mật URL và hàm chuẩn bị media. Các test Node không thay thế trình duyệt thật/kiểm thử live API.

## Kiểm thử nhóm (3 tài khoản test được cấp phép)
1. A, B, C tham gia cùng phòng và dùng bản mới. A gửi TXT nhỏ, ảnh >4 KiB, MP4, PDF và ghi âm. B/C thấy một tin nhắn chung; mỗi người bấm Nhận tệp trực tiếp trên tệp lớn.
2. B/C nhận cùng lúc, so sánh kích thước và SHA-256, phát audio/video, tải xuống, refresh trang và mở lại tệp đã nhận.
3. Cho B rời nhóm trước khi nhận một tệp khác: yêu cầu phải bị từ chối. Thành viên mới ngoài roster lúc chuẩn bị không được nhận tệp P2P cũ. Không thể thu hồi bản sao đã tải.
4. Sender offline: người chưa tải tệp lớn không nhận được; online lại rồi thử.
5. Nếu server không cung cấp roster hợp lệ, ứng dụng hiển thị lỗi và không cấp quyền P2P. Kiểm tra danh sách thành viên nhóm trong UI; không bypass bảo mật.
6. Chạy `npm run test:hybrid`: test Node dùng WebSocket, RTC và IndexedDB giả lập cho logic quyền và fan-out. Không phải kiểm thử mạng WebRTC thật.
