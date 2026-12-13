# Sửa gửi một ảnh nhưng nhận hai lần, danh sách nhóm sai (13/12)

Bản gốc: AppChat-main (10).zip. Giữ WebSocket `wss://chat.longapp.io.vn/chat/chat` và Cloudinary đã cấu hình.

- Mỗi lần gửi hoặc chuyển tiếp media được gắn UUID trong envelope media V1. UUID không phụ thuộc URL hoặc thời gian; giữ tương thích bộ đọc V1. Phản hồi lặp của cùng lần gửi được đối chiếu theo hội thoại, người gửi, người nhận, UUID và nội dung. Một lần gửi mới của cùng ảnh có UUID khác.
- Gộp sự kiện realtime, lịch sử, optimistic/ACK; chỉ gộp những dòng cũ chưa có UUID khi một đối chiếu provisional–history phù hợp trong cửa sổ 30 giây. Không xóa hai ID lịch sử khác nhau nếu không có bằng chứng cùng UUID. Không tự gửi lại khi thiếu ACK; lịch sử lưu thành công không phải biên nhận của người nhận.
- Số chưa đọc dùng thêm UUID để không đếm lại cùng một media khi ID server thay đổi.
- Chỉ nhóm có snapshot thành viên xác minh cho tài khoản hiện tại xuất hiện ở danh sách, dashboard và các trang dùng chung danh sách. Snapshot không còn xác minh thì ẩn nhóm, chặn hiển thị lịch sử/thông báo nhóm và giữ ứng viên để kiểm tra lại. Không giả lập quyền thành viên, không tự JOIN. Nếu backend trả sai roster thì cần sửa backend.
- Menu ba chấm có mục giải tán cho chủ phòng, rời nhóm cho thành viên. Giải tán thật chỉ khả dụng khi backend triển khai API; không sử dụng OUT_ROOM để xóa nhóm của mọi người.
- Loại bỏ các trình chạy server demo không dùng trong bản teacher-only. Không thêm backend media mới.

## Chạy lại
Dừng tất cả Vite cũ. Giải nén vào thư mục riêng, sao chép `.env.local` Cloudinary của bạn vào thư mục gốc (không đưa API secret vào Vite). Chạy `npm ci`, `npm run dev`; cả hai tài khoản phải mở cùng bản mới. Dùng hai profile trình duyệt riêng. Đăng xuất/đăng nhập lại; Ctrl+F5. Không cần xóa localStorage.

## Kiểm thử thực tế
1. A và B xác nhận là thành viên ABC. C không tham gia: không thấy ABC ở sidebar/dashboard, không thấy preview hoặc thông báo nhóm.
2. A gửi một ảnh, B nhận một bong bóng; chờ lịch sử đồng bộ và F5, vẫn một bong bóng. Gửi lại cùng ảnh có chủ ý phải tạo tin mới.
3. Tắt B, A gửi media và đăng xuất, B đăng nhập: tải ảnh từ Cloudinary; kiểm tra video, file, ghi âm tương tự.
4. Mở menu ba chấm: A (owner) thấy giải tán; B thấy rời nhóm. Backend chưa hỗ trợ giải tán thì UI báo chưa hỗ trợ. Không bật VITE_GROUP_DISBAND_EVENT nếu giảng viên chưa tích hợp.
5. Nếu ảnh cũ vẫn xuất hiện hai dòng sau khi cả hai dùng bản mới và F5: kiểm tra SEND_CHAT/GET_ROOM_CHAT_MES xem có hai ID lưu thật khác nhau. Không tự xóa dữ liệu lịch sử server. Chỉ chia sẻ dữ liệu đã che token, mật khẩu, URL media nhạy cảm.

Cloudinary unsigned dùng URL công khai, chỉ phù hợp với media thử nghiệm. Chưa chạy kiểm thử E2E trên tài khoản thật của giảng viên.
