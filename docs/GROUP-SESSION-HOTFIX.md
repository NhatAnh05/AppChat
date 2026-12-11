# Hotfix: mở lời mời nhóm không làm mất phiên

Áp dụng cho AppChat có bản ROOM-ROSTER-UI-HOTFIX (314 test ban đầu). Video ngày 05/12/2026 cho thấy sau khi mở lời mời và thao tác tham gia, giao diện trở về trang đăng nhập. Chưa có WebSocket frame RE_LOGIN/close thực tế nên không kết luận server đã từ chối vì lý do nào.

## Các thay đổi

- Thẻ lời mời dùng React Router `Link` tới đường dẫn nội bộ `/chat?invite=...`, không reload document bằng `<a href>` khi bấm bình thường. Link chia sẻ vẫn là URL tuyệt đối. ChatWorkspace nhận query mới dù đang được mount, mở form xác nhận; không tự JOIN_ROOM.
- Nếu nhóm đã có trong danh sách membership đã xác nhận (GET_USER_LIST hoặc JOIN/CREATE thành công trong phiên), mở nhóm đó thay vì JOIN_ROOM lần nữa. Các nhóm khác vẫn cần xác nhận từ server.
- Thunk tải lịch sử nhóm trong UI không tự đóng socket để thử alias khi đã nhận phản hồi sai cấu trúc hoặc timeout. `ACTION_NOT_EXIT` vẫn cho phép fallback tuần tự như trước. Dữ liệu thiếu chatMess vẫn là lỗi lịch sử; không biến thành mảng rỗng, không đánh dấu trang đã tải. Giữ roster hợp lệ và các tin đã có.
- Tôn trọng cooldown hiện có khi mở chat, mở thông tin nhóm hoặc kiểm tra lịch sử sau gửi thiếu ACK. Nút Thử lại vẫn có thể gửi yêu cầu chủ động. Thời gian cooldown hiện có là 120 giây. Cơ chế cách ly phản hồi timeout vẫn được giữ; một thao tác tiếp theo cần dùng cùng kênh không rõ trạng thái có thể cần xác thực lại. Fallback bằng socket mới vẫn có ở lớp service khi được yêu cầu rõ ràng.
- Không thay đổi RE_LOGIN, không bỏ qua server từ chối phiên, không lưu mật khẩu, không tự gửi lại tin nhắn, không thay đổi media server/giới hạn upload. Nếu server thực sự hết hạn phiên hoặc từ chối RE_LOGIN thì đăng nhập lại là đúng.

## Kiểm thử

- Chạy `npm.cmd test`, `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd audit` trên Windows.
- Đăng nhập, mở chat cá nhân chứa lời mời, bấm Xem lời mời / Tham gia: hộp thoại mở ngay trong app; không reload trang, chưa gửi JOIN_ROOM. Hủy và mở lại, thử một lời mời khác.
- Thử lời mời tới nhóm đã tham gia; chỉ mở nhóm, không JOIN lần nữa. Với nhóm mới, xác nhận và chờ server.
- Kiểm tra lỗi lịch sử thiếu chatMess: phiên vẫn giữ, tin mới vẫn có thể đến, roster nếu hợp lệ vẫn hiển thị. Không tự mở kết nối mới chỉ do phản hồi thiếu trường.
- Khi bị văng tiếp, dùng Edge F12 > Network > Preserve log > WS > Messages; chụp event JOIN_ROOM, RE_LOGIN, status và close code. Che pass, RE_LOGIN_CODE, code phiên, nội dung riêng tư. Không gửi toàn bộ HAR chưa làm sạch.
- Lỗi API lịch sử thiếu trường vẫn cần response thật để sửa đúng contract; không tuyên bố đã khôi phục lịch sử server.
