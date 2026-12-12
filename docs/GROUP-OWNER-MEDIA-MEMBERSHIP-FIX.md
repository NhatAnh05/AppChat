# Sửa gửi/nhận media nhóm khi chủ phòng bị thiếu trong userList

## Nguyên nhân
Ảnh lỗi cho thấy TuanAnh được giao diện hiển thị là trưởng nhóm từ `own`, nhưng việc chuẩn bị media P2P chỉ dựa vào `userList`. Hai luồng này không thống nhất.

## Thay đổi
- Dùng chung danh sách tên xác nhận từ `userList` và `own` của phản hồi lịch sử thành công, đúng tên phòng; không tạo ID giả, không lấy người từng nhắn hoặc danh bạ làm thành viên.
- Áp dụng cho xác minh CREATE/JOIN, gửi/nhận media P2P, xác định quyền trên giao diện. Vẫn kiểm tra danh sách nhận gốc và danh sách hiện tại khi truyền tệp.
- Thiếu tài khoản trong roster không đồng nghĩa server đã từ chối quyền: không tự loại nhóm/xóa lịch sử vì thiếu dữ liệu. Phản hồi từ chối rõ ràng vẫn chặn gửi.
- Dùng tên phòng chuẩn cho descriptor; không dùng cache xác minh nếu có từ chối quyền mới. Không tự gửi lại.
- Phản hồi thiếu roster hoặc không có status success không cấp quyền P2P. Người chỉ xuất hiện trong lịch sử như Khoi60 chưa được xác minh.

## Chạy và kiểm tra
Giải nén riêng, `npm ci`, `npm run dev`. Đăng xuất/đăng nhập lại, mở nhóm rồi làm mới thông tin. Dùng hai tài khoản có tên trong roster/own; thử ảnh trên 4 KiB, video, file, ghi âm. Giữ người gửi online trên thiết bị có file gốc khi người nhận yêu cầu P2P.

## Kết quả
TypeScript đạt; 40/40 kiểm thử mục tiêu đạt (5 ca mới); toàn bộ 433/436 đạt, ba lỗi giống bản trước. Chưa thử trực tiếp hai tài khoản thật trên server giảng viên. Không thay đổi endpoint, không thêm server media. WebRTC có thể cần TURN trên một số mạng. Nếu roster vẫn thiếu người nhận, cần xem phản hồi GET_ROOM_CHAT_MES (che token và dữ liệu riêng tư).
