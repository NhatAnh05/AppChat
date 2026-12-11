# Quản lý nhóm 51–67
Bản này kế thừa Personal Messaging 25–50. Không thay đổi API xác thực, package hoặc giao thức gửi tin.
- 51,52,57,58,65: giữ triển khai hiện có, cần kiểm thử server thật.
- 53: tên hiển thị cục bộ; 54: ảnh đại diện cục bộ tại header và hộp thông tin nhóm, PNG/JPEG/WebP tối đa 512 KB; không đồng bộ sang máy khác.
- 55: gửi lời mời, người nhận tự tham gia. 56,59,60,61,66: cần backend giảng viên, xem GROUP-ROLE-POLICY.md.
- 62: chèn @username; 63: nút + → Nhắc @all, gửi văn bản, không bảo đảm thông báo riêng cho mọi thành viên.
- 64: nút + → Tạo bình chọn, câu hỏi và 2–6 lựa chọn, gửi bằng SEND_CHAT; thành viên trả lời bằng số lựa chọn. Chưa có thống kê tự động hay chặn phiếu trùng.
- 67: ghim tin nhắn cục bộ đã có trong công cụ tin nhắn; chưa có ghim thông báo chung phía server.
- Kiểm thử logic mới: node --experimental-strip-types --test tests/groupExtras.test.mjs (3 đạt). Chưa chạy build hoặc E2E trên máy chủ thật.
