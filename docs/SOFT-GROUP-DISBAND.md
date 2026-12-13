# Giải tán nhóm ở cấp ứng dụng LyraChat

Bản này mặc định dùng SEND_CHAT hiện có, không cần thêm API hoặc dịch vụ. Giữ nguyên Cloudinary và server của giảng viên. Không dùng OUT_ROOM thay cho giải tán.

## Chạy
- Dùng cùng bản source mới trên tất cả thiết bị.
- Sao chép .env.local Cloudinary của bản trước. Nếu có VITE_GROUP_DISBAND_EVENT=GROUP_DISBAND nhưng backend chưa triển khai, xóa/comment dòng đó để dùng soft disband mặc định.
- npm ci; npm run dev.
- Trưởng nhóm vào Nhóm > Của tôi > Giải tán nhóm, hoặc menu chi tiết nhóm. Xác nhận. Thành viên chỉ có chức năng rời nhóm.

## Giao thức
1. Đọc GET_ROOM_CHAT_MES và kiểm tra trường own do server trả về khớp tài khoản đăng nhập.
2. Gửi một control group-disband với request ID ngẫu nhiên và tên phòng qua SEND_CHAT (type room). Sự kiện không phải bong bóng tin nhắn thường.
3. Đọc lại lịch sử server. Chỉ chấp nhận row có ID lưu trên server, đúng phòng, đúng type, đúng sender là owner từ snapshot server. ACK riêng lẻ không đủ. Không tự gửi lại mutation khi ACK không rõ.
4. Đóng/ẩn nhóm, xóa dữ liệu hiển thị Redux, chặn gửi và tham gia, xóa badge chưa đọc, thông báo thành viên. Lưu tombstone theo tài khoản/phòng để không bị GET_USER_LIST làm xuất hiện lại; đồng bộ tab cùng origin qua storage event.
5. Thành viên online nhận marker realtime và đọc lại history; thành viên offline đọc marker khi đồng bộ. Đọc tối đa 10 trang (50 tin/trang) ở lần xác minh nhóm chưa biết và khi tham gia/giải tán; mỗi lần refresh vẫn kiểm tra trang đầu. Marker không xuất hiện trong chat, unread hoặc thông báo tin nhắn thông thường.

## Hạn chế
- Đây là soft disband, không xóa phòng/lịch sử thật khỏi database và không thay đổi phân quyền server. Client cũ/khác vẫn có thể truy cập nếu backend cho phép.
- Phụ thuộc việc server lưu nội dung SEND_CHAT, cung cấp lịch sử và trường own chính xác. Nếu người chưa tham gia không được phép đọc history trước JOIN_ROOM, ứng dụng có thể chỉ phát hiện marker sau JOIN_ROOM; frontend không thể bảo đảm ngăn ghi membership trên server. Nếu marker không còn trong 10 trang hoặc lịch sử bị xóa, thiết bị mới chưa biết tombstone có thể không phát hiện. Cache dùng tên phòng vì API không cung cấp định danh thế hệ phòng ổn định; không tái sử dụng tên phòng đã giải tán.
- URL Cloudinary đã công khai không bị thu hồi. Cache local không phải ranh giới bảo mật.
- Nếu backend hỗ trợ xóa thật, cấu hình VITE_GROUP_DISBAND_EVENT theo contract đã được xác nhận.

## Kiểm thử
`node --experimental-strip-types --test tests/softGroupDisband.test.mjs`
`npm test`
Manual E2E: A tạo nhóm, B và C tham gia; C offline; A giải tán; B nhận thông báo và nhóm biến mất; C đăng nhập, đồng bộ, nhóm biến mất; F5 cả ba; thử mã mời cũ, gửi văn bản/media; B không có nút giải tán. Kiểm thử nhóm khác không bị ảnh hưởng. Dùng tài khoản thử nghiệm và nhóm mới, không dùng dữ liệu cần giữ.
