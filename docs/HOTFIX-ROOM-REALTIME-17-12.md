# 17/12/2026 – Chống bong bóng tin nhắn nhóm bị nhân đôi

## Nguồn và nguyên nhân
- Bản cơ sở: AppChat.zip ngày 17/12/2026, không tự áp dụng FAST/FAST Hotfix cũ.
- API_Chat_WebSocket.xlsx, sheet API Chat WebSocket, hàng 13: SEND_CHAT (Room) broadcast gồm name, to, mes, type; không cam kết id hoặc createAt. Hàng 11: lịch sử nhóm có ID và thời điểm từng bản ghi (50 tin/trang).
- Trước sửa: realtimeMessageId sinh live:UUID cho frame thiếu ID và thời gian; ba frame giống nhau có ba khóa khác nhau. mergeChatHistory chỉ ghép khi số ứng viên khớp một-một; không thể phân biệt ba frame với hai bản ghi thực. Tải lại trang làm mất các hàng live tạm, giải thích hiện tượng ảnh chụp. Chưa có WS capture từ Vercel nên đây là lỗ hổng tái hiện được, không khẳng định Backend đã broadcast lặp ở lần chụp cụ thể.

## Thay đổi
- Frame nhóm thiếu ID server hợp lệ và không có token media hợp lệ trở thành tín hiệu đọc lịch sử, không còn tự sinh bong bóng live. Thời gian giống nhau không được dùng để suy ra hai lần gửi là một.
- Gộp các tín hiệu theo phòng trong 120 ms, tối đa 50 phòng chờ, 200 tuple mỗi batch. Đọc trang 1 bằng fetchRoomChatHistory và giữ nguyên hàng đợi API/xác thực hiện tại. Không gửi lại SEND_CHAT. Có retry hữu hạn (400, 1000, 2500, 5000 ms) nếu đang bận hoặc đọc lỗi; nếu chưa có bản ghi mới, đọc thành công tối đa hai lần/batch. Tín hiệu đến trong lúc đọc sẽ kích hoạt batch tiếp theo.
- Hiển thị ID thật của lịch sử, giữ nguyên các ID khác nhau dù nội dung, người gửi và thời gian giống hệt nhau. Frame có ID bền vững hoặc token media hợp lệ vẫn dùng luồng realtime hiện tại. Không sửa luồng ACK phía gửi hoặc chat cá nhân.
- Chỉ thông báo các bản ghi phù hợp trong trang đã đọc và đã commit Redux, chưa biết trước batch, đúng phòng/người gửi và thời gian hợp lý; sử dụng ID server, không nhân thông báo dựa trên số frame. Vẫn xác minh thành viên, kiểm tra phiên, phiên bản quyền truy cập; hủy lịch chờ khi logout, rời nhóm, nhóm bị từ chối hoặc giải tán. Không tạo phòng mới từ frame lạ.
- Tradeoff: bản tin nhóm không ID cần đợi một lượt đọc lịch sử (120 ms gộp + độ trễ API/hàng đợi), không bảo đảm latency cố định. Nếu lịch sử chưa khả dụng, sẽ đợi retry hữu hạn hoặc cơ chế đồng bộ thông thường, không dựng tin giả.

## Kiểm thử
- ZIP gốc: 498/500 PASS. Bản sửa: 504/506 PASS (6 test mới đạt). Hai test cũ vẫn fail: p2Hotfix1.test.mjs (markup toolbar/status) và teacherOnly.test.mjs (Demo Server còn trong bản gốc). Không sửa hai test này ngoài phạm vi.
- TypeScript tsc -b --force PASS. ESLint module và test mới PASS; App.tsx vẫn 4 lỗi, 1 cảnh báo cũ, bằng baseline.
- Build Vite trên Linux chưa chạy được do node_modules Windows thiếu native binding Rolldown. Chưa test browser, Vercel hoặc API thật.

## Cài đặt
Giải nén vào thư mục gốc AppChat đang dùng đúng bản ngày 17/12. Không cần xóa tệp hoặc cài thêm thư viện. Nếu nhánh làm việc khác bản cơ sở, merge App.tsx thay vì ghi đè. Chạy npm.cmd test và npm.cmd run build; deploy lại Vercel từ nhánh chứa thay đổi. F5 một lần để nạp bản mới, sau đó thử 2 tài khoản: gửi hihi hai lần, hello, 1, 2; xác minh phía nhận thấy đúng số tin trước và sau F5. Thử gửi 3 hai lần hợp lệ, chuyển phòng, logout và nhận trong tab nền. Nếu còn nhân đôi, thu frame SEND_CHAT và GET_ROOM_CHAT_MES đã che nội dung nhạy cảm, thông tin phiên và mật khẩu để đối chiếu ID thật.
