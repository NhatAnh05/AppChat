# Hotfix danh bạ cá nhân

## Nguyên nhân
`ContactDirectory` trước đây lọc toàn bộ `state.contacts.friends` theo `savedContactNames`, kể cả khi mảng lưu cục bộ rỗng. Tin nhắn cá nhân vẫn có thể hiện trong sidebar do sidebar sử dụng dữ liệu hội thoại hợp lệ. Tài liệu API_Chat_WebSocket.xlsx, hàng 7: GET_USER_LIST trả các phòng và bạn chat gần nhất, không có API kết bạn hai chiều. Giữ nguyên bước xác minh ứng viên hiện tại, không công bố toàn bộ người dùng từ danh sách thô. Giới hạn 10 trang khi đồng bộ lại là giới hạn đọc lịch sử, không phải lỗi danh bạ.

## Thay đổi
- Danh bạ và sidebar sử dụng cùng phép chiếu `personalContactEntries`: người có tin nhắn cá nhân hợp lệ thuộc tài khoản hiện tại hoặc được lưu chủ động. Không thêm từ dữ liệu nhóm, bản sao lưu, tin lỗi/chờ xác nhận hoặc chỉ mở kết quả tìm kiếm. Giữ tên hệ thống và metadata hiện có; không gán offline khi chưa có xác nhận.
- Tất cả hiển thị cả hai nguồn; Đã lưu chỉ hiển thị liên hệ lưu trên thiết bị. Tìm kiếm theo tên hoặc username, không dấu; trạng thái chưa xác minh tách riêng. Có trạng thái đang đồng bộ và nút lưu liên hệ khi rỗng.
- Cảnh báo giới hạn backfill 10 trang chuyển vào đúng hội thoại; có thể đóng, tự xóa khi lần đồng bộ sau thành công. Không tăng số trang tự động, không thay đổi ACK, xác minh nhóm hay API.
- Danh bạ đã lưu vẫn là localStorage theo tài khoản/origin, không phải quan hệ kết bạn đồng bộ server. Hội thoại có thể chưa xuất hiện trong lúc chưa xác minh được dữ liệu hoặc khi chỉ có dữ liệu ngoài phạm vi lịch sử đã tải.

## Kiểm thử trên Vercel
Build và redeploy bản mới. Đăng nhập tài khoản đã có tin nhắn cá nhân, mở Danh bạ > Bạn bè > Tất cả; so sánh với các cuộc trò chuyện cá nhân đã xác minh. Bộ lọc Đã lưu có thể vẫn bằng 0 nếu chưa lưu thủ công. Lưu một liên hệ có thật, thử F5 trên cùng trình duyệt, kiểm tra không trùng; thử tài khoản khác; tìm tài khoản chưa từng gửi tin nhưng không lưu, kiểm tra không tự thêm. Thử làm mới, trạng thái chưa xác minh và tab nhóm. Không xóa localStorage để sửa lỗi. Kiểm tra GET_USER_LIST và lịch sử cá nhân trong Network > WS; che mật khẩu, mã phiên và nội dung riêng tư.
