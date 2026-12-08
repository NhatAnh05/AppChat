# API 16 – Kiểm tra tài khoản tồn tại

- `chat_API.xlsx` quy định request event `CHECK_USER_EXIST`, `data: { "user": "ti" }` qua action `onchat`.
- Một số máy chủ/API16 dùng alias request `CHAT_CHECK_USER_EXIST`; frontend giữ alias này làm fallback khi event theo Excel bị từ chối (`ACTION_NOT_EXIT`).
- Phản hồi dùng event `CHECK_USER_EXIST`, `status: "success"`, `data: { "status": true }` nếu tồn tại; `false` nếu không tồn tại.
- Các giao diện tìm người dùng dùng chung `userService.checkUserExist`, tránh gửi nhầm event `CHECK_USER_EXIST`.
- API cần socket đã đăng nhập. Phản hồi không có request ID nên các lần kiểm tra được xếp hàng để tránh gán nhầm.
- Đây là kiểm tra tài khoản, không phải API tìm kiếm gần đúng hay cung cấp hồ sơ.
- Chưa thử trực tiếp trên backend production.
