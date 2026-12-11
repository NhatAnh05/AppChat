# Nhắn tin cá nhân – rà soát STT 25–50

Bản vá dựa trên AppChat-main (8), không đổi event API, logo hoặc màu thương hiệu.

| STT | Chức năng | Sau bản vá |
|---|---|---|
|25|Văn bản|Có mã triển khai|
|26|Emoji|Có mã triển khai|
|27|Sticker|Bổ sung bộ chọn 12 biểu tượng, gửi envelope media hiện có; không phải bộ ảnh sticker riêng|
|28–32|Ảnh, video, tệp, thoại, GIF|Có mã triển khai; cần kiểm tra media server từ hai thiết bị|
|33|Liên kết và xem trước|Bổ sung thẻ URL/tên miền/đường dẫn; chưa có tiêu đề, ảnh, mô tả Open Graph|
|34–35|Reply, Reaction|Có mã triển khai; hai phía cần phiên bản tương thích|
|36–37|Chỉnh sửa, thu hồi|Chờ API thật|
|38|Xóa phía người dùng|Ẩn cục bộ, có thể khôi phục|
|39|Chuyển tiếp|Có mã triển khai; URL media có quyền theo hội thoại không được chuyển tiếp tùy ý|
|40|Sao chép|Thêm nút trên từng tin|
|41|Ghim|Cục bộ|
|42|Tìm kiếm|Lịch sử đã tải|
|43–44|Lịch sử, thời gian|Có mã triển khai|
|45|Typing|Chờ API realtime|
|46–47|Đang gửi, đã gửi|Có mã triển khai; ACK không phải receipt|
|48–49|Đã nhận, đã xem|Chờ API receipt|
|50|Retry|Thêm nút retry thủ công cho tin cá nhân failed; không retry tin unconfirmed hoặc backup|

## Chạy và kiểm thử
`npm ci`, `npm test`, `npm run build`, `npm run dev:full`.
Dùng A và B trên hai trình duyệt. Gửi sticker, URL, reply, copy; cố gửi khi mất kết nối hoặc server từ chối, thử retry tin failed sau khi kiểm tra lịch sử. Kiểm tra không hiện retry với tin unconfirmed. Không suy diễn đã nhận/đã xem từ ACK. Thử F5 hai phía.

Kiểm thử Node: 328 pass, 8 fail do thiếu @reduxjs/toolkit, 2 skip; 3 test mới pass. TypeScript/build chưa xác minh vì thiếu dependencies (vite/client, node). Chưa chạy API thật hoặc UI trình duyệt. Không bổ sung event API chưa được công bố.
