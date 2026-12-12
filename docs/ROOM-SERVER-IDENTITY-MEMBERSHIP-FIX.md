# Sửa tên, lịch sử và quyền thành viên nhóm theo dữ liệu server

## Nguyên nhân xác định từ mã nguồn
- Bản trước dùng GET_USER_LIST để xác nhận quyền thành viên sau ACK thiếu dữ liệu và bỏ qua JOIN_ROOM khi nhóm đã xuất hiện trong danh sách. Danh sách hội thoại không chứng minh quyền gửi tin hiện tại.
- Đồng bộ danh sách giữ ID cũ dù tên chuẩn do server trả khác chữ hoa/thường; biệt danh cục bộ cũng ghi đè tên chính. Kế hoạch tải lịch sử tiếp tục dùng ID cũ.
- Lỗi API có thể nằm trong `data.mes`, trong khi bộ giải mã WebSocket trước đây chỉ đọc `mes` ở cấp ngoài. Lỗi gửi có `data.name` là tên phòng có thể bị bỏ qua.

## Thay đổi
- CREATE_ROOM/JOIN_ROOM chỉ là ACK bước đầu. UI gọi GET_ROOM_CHAT_MES (alias tương thích nếu server trả ACTION_NOT_EXIT) để lấy snapshot mới đúng phòng, status success, danh sách thành viên có tài khoản đang đăng nhập và lịch sử hợp lệ. Không báo thành công nếu chưa xác minh được.
- Nếu phòng đã có trong danh sách, đọc roster trước khi bỏ qua JOIN_ROOM. Khi server từ chối hoặc roster không chứa tài khoản, thao tác tham gia do người dùng yêu cầu sẽ gửi JOIN_ROOM thực sự. Không tự gửi lại tin nhắn hoặc mutation.
- Tên gốc do server trả là tên chính và dùng làm ID/đích gửi; biệt danh vẫn là dữ liệu hiển thị phụ. Tên phòng đã xác minh không bị ghi đè bởi biến thể tên từ danh sách. Không giữ ID tên cũ khi lập kế hoạch tải lịch sử.
- Sau xác minh, xóa snapshot lịch sử cũ trong Redux của phòng đó, nạp roster và lịch sử mới đúng phòng. Không xóa lịch sử trên server. Không chấp nhận tin realtime thiếu loại hoặc có loại lạ.
- Khi server trả lỗi không là thành viên, ngừng gửi, bỏ dữ liệu phòng đang hiển thị, không để danh sách cũ thêm lại phòng trong phiên; có thông báo lỗi rõ ràng. Chỉ xác minh lại bằng yêu cầu đọc thành viên mới. Giữ nháp tin văn bản khi nhóm bị từ chối quyền.
- Server vẫn là wss://chat.longapp.io.vn/chat/chat; không chạy backend giả lập trong `npm run dev`.

## Kiểm tra trên Windows
Giải nén ZIP mới vào thư mục riêng, mở WebStorm, chạy `npm ci`, `npm run dev`. Đăng xuất tài khoản ở bản cũ rồi đăng nhập lại ở bản mới. Dùng hai tài khoản khác nhau, tốt nhất hai trình duyệt hoặc một cửa sổ ẩn danh. A tạo nhóm, B tham gia đúng tên phòng, xác nhận thông báo chỉ xuất hiện sau GET_ROOM_CHAT_MES success với roster có B. Gửi văn bản/emoji hai chiều, F5 và so sánh lịch sử. Nếu gửi bị server từ chối, thử tham gia lại bằng tên gốc, không nhấn gửi liên tục.

Nếu vẫn lỗi: F12 > Network > WS > Messages; cung cấp request/response của JOIN_ROOM, GET_USER_LIST, GET_ROOM_CHAT_MES, SEND_CHAT, che mật khẩu, mã RE_LOGIN_CODE, nội dung và dữ liệu riêng tư. Không gửi toàn bộ HAR chưa làm sạch.

## Giới hạn
Bộ test dùng WebSocket mô phỏng; chưa kiểm chứng hai tài khoản thật trên server. Các trường dữ liệu ngoài cấu trúc có bằng chứng trong project không được tự suy đoán. Nếu server trả roster/lịch sử không hợp lệ, app sẽ báo chưa xác minh thay vì giả định đã tham gia. Tên hiển thị phụ và cài đặt xóa lịch sử cục bộ không bị xóa toàn bộ. Ba lỗi test cũ nằm ngoài phạm vi hotfix: kiểm tra toolbar bubble, realtimeReplay và sự tồn tại của file demo không sử dụng trong chế độ server thầy. Không thay đổi endpoint hoặc dependency.
