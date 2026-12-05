# Hotfix lịch sử nhóm – API hàng 11

## Chẩn đoán
- `API_Chat_WebSocket.xlsx`, sheet 1, hàng 11: request/success `CHAT_PEOPLE_GET_MES`, error `GET_ROOM_CHAT_MES`, payload `{name,page}`, response thành công `{name,user,chatMess}`. Sheet 2 ghi rõ tên event không nhất quán và chưa xác minh API thật.
- Bản nguồn trước sửa mặc định `GET_ROOM_CHAT_MES`. Phản hồi đúng tên phòng nhưng `chatMess` không phải mảng hợp lệ làm parser từ chối, không thử API còn lại.
- Ảnh nhóm Ăn Uống chứng minh parser từ chối cấu trúc, nhưng không xác định được `chatMess` thật là null, thiếu trường, chuỗi hay object. Không tự suy ra lịch sử trống.

## Thay đổi
- Mặc định lịch sử nhóm gọi đúng event Excel. Cá nhân và presence giữ mặc định cũ. `VITE_CHAT_API_PROFILE=legacy` vẫn ưu tiên alias cũ; `excel` ưu tiên Excel toàn bộ.
- Retry tối đa một yêu cầu đọc bằng event còn lại nếu server không hỗ trợ, timeout hoặc trả success đúng tên nhóm nhưng `chatMess` sai kiểu. Timeout và sai kiểu dùng socket mới đã RE_LOGIN, không sử dụng lại phản hồi đến muộn của socket cũ. Không retry SEND_CHAT, JOIN_ROOM, CREATE_ROOM, OUT_ROOM. Không retry khi server từ chối quyền hoặc dữ liệu tin nhắn sai phạm vi.
- Chỉ ghi nhớ event nhóm có lịch sử hợp lệ. Sau khi cả hai lần đọc không có trang hợp lệ, giữ lỗi thật; tự polling tạm dừng 120 giây khi lỗi kiểu dữ liệu/timeout, nút Thử lại vẫn hoạt động. Nếu lần fallback timeout/không hỗ trợ, giữ thông báo lỗi cấu trúc từ lần đầu, không báo cả hai event không được hỗ trợ.
- Khi trang lỗi kiểu `chatMess` nhưng response `success` đúng nhóm và `user` hợp lệ, Redux có thể cập nhật roster độc lập, vẫn giữ lỗi lịch sử, không đánh dấu trang đã tải. Không tạo thành viên giả. Không nhận dữ liệu sau rời nhóm/đổi phiên. Nếu lần fallback trả lỗi quyền thì không sử dụng roster từ response lỗi trước đó.
- Thông báo hiển thị kiểu `chatMess` lỗi (thiếu trường, null, chuỗi/object sai cấu trúc). Nhật ký API có thêm `room-history-fallback`, giữ mã `room-history-rows-*`. Nhật ký chỉ chứa mã chẩn đoán cố định, không chứa payload tin nhắn/tên thành viên/token.

## Cách thử trên Windows
1. Dừng Vite + media server. Ghi đè các file bản vá vào thư mục AppChat (không xóa dữ liệu upload). Không cần cập nhật dependency.
2. `npm.cmd test`, `npm.cmd run build`, `npm.cmd run lint`.
3. Chạy cấu hình cũ: `MEDIA_PORT=8788`, Arguments `-- --local-media --port 5174 --strictPort`. Mở `http://127.0.0.1:5174/chat`, Ctrl+F5.
4. Vào nhóm Ăn Uống, nhấn Thử lại, xem Nhật ký API. Kiểm tra cả nhóm khác, danh sách thành viên, gửi/nhận một tin có nội dung thử nghiệm duy nhất qua hai tài khoản, F5 và kiểm tra lịch sử.
5. Nếu cả hai event vẫn lỗi, gửi mã `room-history-rows-*` hoặc cấu trúc response trong Network > WS > Messages đã che nội dung, token, mã truy cập media và mật khẩu. Không gửi raw frame đăng nhập.

## Xác minh
- Bản AppChat.zip được cung cấp có 295 test trước khi sửa, không có docs/P3-QUALITY.md hay script pack:source của bản P3 trước. Bản vá chỉ chứa các file thay đổi, không ghi đè package.json, các file tối ưu P3 hay media server.
- 300/300 test Node thành công (5 test mới), không skip. Các test contract cũ được cập nhật theo event mặc định mới, vẫn kiểm tra alias và lỗi quyền. TypeScript và ESLint đạt.
- Build Vite trên Linux thiếu native binding Rolldown tương ứng; chưa xác nhận build Windows. Không có tài khoản test/response thật của giảng viên để xác minh API live. Các test fallback dùng WebSocket giả lập; chưa khẳng định nhóm Ăn Uống đã tải được trên server thật.
