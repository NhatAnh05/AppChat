# Hotfix: 20 tệp, danh sách thành viên và tên hiển thị nhóm

Áp dụng trên bản AppChat được cung cấp. ZIP chỉ chứa các tệp thay đổi, giải nén đè vào thư mục chứa package.json. Không thay đổi package-lock.json, không xóa uploads, lịch sử hoặc cấu hình máy chủ.

## Thay đổi
- Bộ chọn ảnh, GIF, video và tệp hỗ trợ nhiều tệp, tối đa 20 mỗi lần. Giới hạn dùng chung với codec album; tệp vẫn tối đa 25 MiB/tệp, tải tuần tự. Giới hạn SEND_CHAT 10.000 ký tự sau mã hóa vẫn giữ nguyên; album có URL/tên tệp quá dài có thể cần chia thành nhiều lượt gửi. Không tự gửi lại khi ACK không rõ.
- Danh sách hiển thị kết hợp userList hợp lệ, own (trưởng nhóm do API báo) và tài khoản hiện tại nếu đã xác nhận tham gia nhóm. Không tạo ID máy chủ giả, không dùng người từng nhắn làm thành viên hiện tại, không thay đổi cơ chế phân quyền. Loại trùng không phân biệt hoa thường; tài khoản trưởng nhóm và tài khoản hiện tại được ưu tiên ở đầu. Nếu danh sách chưa đầy đủ, ghi rõ số thành viên đã biết.
- Tab Thông tin nhóm → Quản lý → Đổi tên hiển thị: lưu riêng theo tài khoản và trình duyệt, tối đa 80 ký tự; có thể khôi phục tên gốc. Tên hiển thị cập nhật header, danh sách chat, dashboard và thông báo; tìm theo cả tên gốc và tên hiển thị. ID nhóm, tên phòng gốc, mã/link mời và luồng WebSocket không đổi. API giảng viên chưa có thao tác đổi tên phòng thật; tên mới không đồng bộ sang tài khoản/thiết bị khác.

## Kiểm tra
- TypeScript `tsc -b --force`: đạt.
- ESLint mã nguồn và bài kiểm thử mới: đạt.
- `npm test`: 342/342 đạt (4 bài mới).
- Vite build chưa đạt tới bước bundling vì node_modules Windows không có `@rolldown/binding-linux-x64-gnu` trong môi trường Linux. Chạy trên Windows để xác minh build production.

## Kiểm tra thực tế trên Windows
1. Dừng AppChat. Giải nén bản vá đè vào thư mục dự án. Chạy `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`.
2. Chạy `npm.cmd run dev:full -- --local-media --port 5174 --strictPort` nếu thử tệp mẫu trên cùng máy.
3. Dùng hai tài khoản: mở nhóm, nhấn Thông tin nhóm → Thành viên → Làm mới. Kiểm tra tài khoản đang đăng nhập, trưởng nhóm, tên không trùng và số đã biết. API thiếu người khác ngoài hai nguồn xác minh vẫn không thể khôi phục bằng frontend.
4. Gửi 20 ảnh nhỏ, kiểm tra phía nhận và F5; thử chọn 21 tệp phải bị chặn. Kiểm tra video/GIF chọn nhiều. Không dùng dữ liệu nhạy cảm trong chế độ local-media.
5. Đổi tên hiển thị ở tab Quản lý. Kiểm tra danh sách, tìm theo tên mới, F5, gửi tin, mã mời, tên gốc và tài khoản khác. Tên máy chủ không đổi.
