# Quản lý nhóm, quyền và thông báo — bản sửa tiếp theo TestAppChat-8-Fix

## Frontend trên server giảng viên
- Cùng một bộ lọc vai trò ở sidebar và dashboard: Tất cả / Nhóm của tôi (owner) / Nhóm đã tham gia (non-owner đã xác minh). `own` được tính là thành viên ngay cả khi thiếu trong `userList`. Quyền chưa xác minh không được xếp vào hai loại.
- Chủ phòng có hành động giải tán (không có rời); thành viên có hành động rời (không có giải tán/chuyển quyền). Rời và giải tán phải đọc lại quyền trước lệnh và chờ ACK. Không gọi OUT_ROOM để giải tán.
- Tin realtime chỉ được công bố nếu phòng thuộc tài khoản, cả người gửi và người nhận xuất hiện trong roster đã xác nhận hoặc là owner. Sự kiện phòng ngoài danh sách bị bỏ qua. Người gửi chưa biết trong phòng đã tham gia kích hoạt đọc lại lịch sử/roster có giới hạn, sau đó mới xử lý buffer. Không gán quyền từ nội dung tin nhắn. Lịch sử do server trả có thể chứa người từng là thành viên: không suy ra họ đang là thành viên.
- So sánh roster server theo phiên để thông báo người mới được xác nhận. Lần đọc đầu là baseline; không thông báo thành viên cũ, không đếm trùng, không suy ra join từ tin nhắn, không thông báo lặp khi roster thiếu rồi có lại. API hiện tại không có event join chính xác cho người đang offline, nên không cam kết thời điểm tham gia hoặc thông báo mọi lần rejoin; cần event server cho chức năng này.
- Không hiện nội dung hội thoại hoặc gửi từ composer khi chưa xác minh quyền. Dữ liệu server gửi qua mạng không thể được bảo mật bằng React; backend phải kiểm tra quyền trước khi trả history/send/broadcast. Các thành viên cũ bị lỗi dữ liệu DB cần giảng viên sửa membership.

## Giải tán nhóm: hợp đồng tích hợp đề xuất, chưa có trong API được cung cấp
Tài liệu project hiện chỉ có CREATE_ROOM/JOIN_ROOM/OUT_ROOM và đọc/gửi tin. Không bật tính năng khi backend chưa hỗ trợ. Bản này chuẩn bị giao diện xác nhận và transport có correlation. Giảng viên có thể triển khai event `GROUP_DISBAND` hoặc tên được thống nhất, với hợp đồng:

Request: `{ "action":"onchat", "data":{"event":"GROUP_DISBAND","data":{"name":"Tên phòng gốc","requestId":"uuid"}}}`

ACK thành công sau commit DB: `{ "event":"GROUP_DISBAND", "status":"success", "data":{"name":"Tên phòng gốc","requestId":"uuid","deleted":true}}`

ACK lỗi: `{ "event":"GROUP_DISBAND", "status":"error", "mes":"Forbidden", "data":{"name":"Tên phòng gốc","requestId":"uuid"}}`

Chỉ sau khi server thực hiện hợp đồng, thêm `VITE_GROUP_DISBAND_EVENT=GROUP_DISBAND` vào `.env.local` và khởi động lại Vite. Không cấu hình OUT_ROOM hoặc tự thử event trên nhóm thật. Frontend không tự báo thành công nếu timeout, ACK khác phòng/requestId, thiếu deleted:true, hoặc server từ chối.

Backend: lấy actor từ session đã xác thực, khóa phòng bằng ID thật; chỉ owner được giải tán; trong transaction vô hiệu hóa phòng/membership/quyền truy cập lịch sử và file, lưu tombstone/idempotency cho requestId; commit rồi trả ACK. Các client thành viên khác phải nhận thông báo giải tán từ server hoặc thấy `Room not found`/từ chối quyền trong lần đồng bộ kế tiếp. Không cho đọc/gửi/join phòng đã giải tán; không tái sử dụng định danh cũ. Tham khảo `server/group-role-policy.mjs` là module luật miền độc lập, KHÔNG phải backend giảng viên đang chạy. Không có database hoặc quyền triển khai server trong project này.

## Kiểm thử lại bằng 3 tài khoản
1. A tạo nhóm, B tham gia, C không tham gia; A thấy đúng nhóm của tôi, B thấy nhóm đã tham gia, C không thấy cuộc trò chuyện hoặc tin mới. C chỉ có thể tìm nhóm rồi xác nhận tham gia bằng JOIN_ROOM.
2. A và B trao đổi tin. A nhận thông báo người mới khi danh sách server xác nhận B; không tăng số lượng khi B tham gia lại. C không nhận tin nhóm trên UI; kiểm tra Network/WS để xác nhận server cũng không broadcast tới C.
3. B rời nhóm, A không bị rời; B không được đọc/gửi. A không có nút rời. Thử nhóm cũ có `own` nhưng thiếu trong userList.
4. Chỉ nếu backend đã triển khai: A giải tán một nhóm test, B và C không được xóa; timeout/ACK sai không làm biến mất nhóm. Sau ACK, kiểm tra lại từ B và đăng nhập lại. Không thử trên nhóm cần giữ.
5. `npm ci`, `npm run dev`, `npm test`, `npm run build`. Chưa chạy E2E trên server thật vì không có ba tài khoản thử nghiệm.
