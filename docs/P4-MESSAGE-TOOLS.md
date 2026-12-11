# P4 – Tiện ích tin nhắn (đợt 1)

Áp dụng lên AppChat đã cài `LyraChat-Hotfix-20-Tep-Thanh-Vien-Doi-Ten.zip`. Không thay dependency, media, API gửi/nhận hay quyền nhóm.

| Mã | Trạng thái | Phạm vi |
| --- | --- | --- |
| P4.01 | Chờ API | Chỉnh sửa tin thật trên server |
| P4.02 | Chờ API | Thu hồi tin với mọi người |
| P4.03 | Đã triển khai | Ẩn ở phía bạn, có thể khôi phục; không xóa DB |
| P4.04 | Đã triển khai | Ghim riêng trên trình duyệt; xem danh sách tin ghim đã tải |
| P4.05 | Đã triển khai | Đánh dấu hội thoại chưa đọc riêng; không cộng giả số tin mới |
| P4.06 | Chờ API | Trạng thái đang nhập giữa hai tài khoản |
| P4.07 | Một phần | Đang gửi / ACK máy chủ / có trong lịch sử / chưa xác nhận / thất bại; không suy ra đã nhận hoặc đã xem |
| P4.10 | Đã triển khai | Lọc tin đã tải theo từ khóa không dấu, người gửi, ngày Việt Nam, loại nội dung |

## Sử dụng
- Di chuột hoặc focus tin nhắn có ID ổn định: nút ghim và ẩn (có xác nhận). Tin tạm, chưa có ID server hoặc bản sao chưa xác minh không được ghim/ẩn.
- Thanh công cụ phía trên lịch sử: số tin ghim đã tải, quay lại toàn bộ tin. Biểu tượng tìm kiếm ở header mở bộ lọc; xóa bộ lọc để về danh sách thông thường. Tải thêm trang nếu chưa thấy tin cũ.
- Công cụ tin nhắn > Khôi phục tin đã ẩn: khôi phục toàn bộ tin ẩn trong hội thoại hiện tại. Không ảnh hưởng nhóm khác.
- Biểu tượng phong bì ở mỗi hội thoại: đánh dấu chưa đọc, đóng hội thoại nếu đang mở. Dấu chấm riêng không phải số lượng tin nhắn chưa đọc thật. Mở hội thoại trong cửa sổ đang hoạt động để bỏ dấu.
- Tùy chọn ghim/ẩn lưu localStorage riêng theo tài khoản và định danh hội thoại/tin. Không đồng bộ giữa thiết bị hoặc tab đang mở; không sửa Redux history hoặc máy chủ. Ẩn không phải xóa an toàn: bản sao lưu, trích dẫn cũ và dữ liệu máy chủ vẫn có thể chứa tin. Tối đa 5000 ID ẩn và 5000 ID ghim/tài khoản; báo lỗi nếu hết quota.

## Tích hợp API còn thiếu (đề xuất, chưa được triển khai)
API_Chat_WebSocket.xlsx hàng 3–16 không mô tả edit, recall, typing, delivery/read receipts. Cần giảng viên bổ sung các thao tác được xác thực: chỉnh sửa/thu hồi dựa vào ID tin và quyền người gửi; broadcast cập nhật và lịch sử trả phiên bản mới hoặc tombstone; typing theo hội thoại có TTL, rate limit, không lưu DB; receipt do thiết bị nhận gửi sau khi nhận/đọc, gắn ID tin và người nhận. Với nhóm phải xác nhận theo từng thành viên. Không gọi event chưa công bố, không giả lập bằng SEND_CHAT văn bản, không biến ACK/lịch sử thành đã xem.

## Kiểm tra
Node tests: 351 đạt (342 cũ + 9 mới), TypeScript và ESLint src. Build Vite trên Linux thiếu native binding Rolldown của Linux do node_modules đi kèm Windows. Kiểm tra build, lint toàn dự án và giao diện trên Windows; chưa chạy API thật hoặc test trình duyệt.
