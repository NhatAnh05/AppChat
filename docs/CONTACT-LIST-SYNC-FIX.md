# Bản sửa đồng bộ danh sách

- Giữ nguyên các sửa lỗi nhóm của bản Group-Fix và endpoint WebSocket giảng viên.
- Làm mới GET_USER_LIST mỗi 30 giây khi tab hiển thị và kết nối xác thực, khi focus/quay lại tab, vào Nhóm/Danh bạ hoặc nhận tin phòng chưa biết. Giới hạn trigger nền tối thiểu 5 giây, dùng chung yêu cầu đang chạy.
- Nếu CREATE/JOIN/OUT đã xác nhận trong khi đang lấy danh sách, bỏ snapshot cũ và đọc lại. Xác minh membership từ ACK thiếu dữ liệu bằng một yêu cầu GET_USER_LIST mới, không tái sử dụng promise đã chạy trước thao tác.
- Hỗ trợ snapshot mảng hoặc bọc trong list/userList/data, và type 0/1 dạng chuỗi. Từ chối snapshot lỗi, không xóa danh sách đang có. Những biến thể bổ sung được kiểm thử mô phỏng, chưa xác nhận server thật trả các biến thể này.
- Thêm nút đồng bộ ở danh sách trò chuyện; nút làm mới trang nhóm luôn hiện cả khi rỗng. Hiển thị đang tải hoặc lỗi thay cho trạng thái rỗng gây hiểu nhầm.
- Không thêm nhóm chỉ vì nhận tin từ nhóm chưa xác minh. Không dùng dữ liệu giả để xác nhận membership.

## Kiểm thử
TypeScript: đạt. 6/6 ca mới đạt; 25/25 ca mục tiêu (bao gồm API 1–5 và group repair) đạt. Toàn bộ 421/424 đạt; 3 lỗi cũ trùng với bản trước (p2Hotfix1, realtimeReplay, teacherOnly). Chưa kiểm thử UI trên trình duyệt hoặc end-to-end với server giảng viên thật. Vite build Linux vẫn có giới hạn dependency native Windows ghi ở GROUP-MEMBERSHIP-SEND-REPAIR.md.

## Kiểm tra thực tế
Chạy npm ci, npm run dev. Hai tài khoản A/B tạo và tham gia một phòng mới, kiểm tra danh sách Nhóm, Danh bạ, Tin nhắn; bấm đồng bộ, F5, mở lại tab, gửi tin nhắn nhóm. Nếu server không trả phòng đã tham gia trong GET_USER_LIST sau khoảng đệm 60 giây, cần kiểm tra server; client không giữ phòng vô thời hạn trái với snapshot xác thực. Che thông tin cá nhân/mã phiên khi gửi nhật ký API.
