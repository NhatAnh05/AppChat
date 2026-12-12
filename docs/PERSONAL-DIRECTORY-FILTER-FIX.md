# Lọc danh sách hội thoại theo tài khoản

GET_USER_LIST chỉ cung cấp name/type/actionTime, không chứng minh quan hệ bạn bè hoặc quyền thành viên. Không đưa trực tiếp các dòng trả về vào Redux.

- Nhóm: đọc GET_ROOM_CHAT_MES theo đúng tên; chỉ thêm khi phản hồi thành công cùng phòng xác nhận tài khoản trong userList hoặc own. Không dùng người từng nhắn làm bằng chứng thành viên. Nhóm chưa xác minh không hiện, kể cả khi có tên trong danh sách thô. Khi server từ chối quyền, nhóm bị loại; lỗi mạng không tự coi là đã rời nhóm. Nhóm đã tham gia được kiểm tra lại; thao tác rời nhóm có khoảng bảo vệ trước phản hồi cũ.
- Cá nhân: chỉ hiện người có tin nhắn thật giữa hai tài khoản hoặc liên hệ được lưu rõ ràng. Không hiện chính mình, người chỉ được tìm kiếm, gói điều khiển, tin gửi lỗi hoặc bản sao lưu chưa xác thực. Danh bạ chỉ chứa liên hệ được người dùng lưu từ mục Danh bạ. Danh bạ lưu cục bộ theo tài khoản; không phải quan hệ kết bạn hai chiều vì API hiện tại không cung cấp tính năng này. Lịch sử hợp lệ vẫn hiển thị trong Tin nhắn kể cả người chưa lưu vào danh bạ.
- Dữ liệu được kiểm tra tuần tự (API không có request ID), cache ngắn cho ứng viên để giảm tải. Không tạo/join phòng tự động trong khi kiểm tra danh sách. Danh sách có thể xuất hiện dần trong lần đăng nhập đầu.
- Không thay đổi server hoặc xóa dữ liệu trên server. Tên nhóm dùng tên trả về từ server. Các mục yêu thích/lưu trữ/thư mục cùng dùng danh sách hội thoại đã lọc.

Kiểm tra: npm ci; npm run dev. Đăng nhập TuanAnh, bấm làm mới; xác nhận tài khoản bản thân không xuất hiện, nhóm chưa tham gia không xuất hiện, nhóm có own/userList xác nhận xuất hiện; tìm tài khoản chưa từng nhắn, mở chat rồi rời không gửi, không tạo mục mới. Gửi/nhận một tin thật để tạo mục mới. Mở Danh bạ > Lưu liên hệ và thử tải lại; đổi sang tài khoản khác để xác nhận danh bạ riêng. Thử tạo/tham gia/rời nhóm và tải lại trang.

Kiểm thử tự động: TypeScript pass; 5/5 test mới pass; 438/441 test toàn dự án pass (3 lỗi đã có trên bản trước). Chưa kiểm thử server thật bằng tài khoản người dùng.
