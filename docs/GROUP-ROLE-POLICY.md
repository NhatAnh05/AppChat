# Phân quyền nhóm – tích hợp theo API thực tế

## Phạm vi bản vá

- Frontend hiện tại: nhận `own` từ phản hồi lịch sử hợp lệ, đối chiếu với `userList`/roster đã xác minh, lưu theo từng phòng trong Redux và hiển thị nhãn Trưởng nhóm. Sau CREATE_ROOM đã xác nhận, gắn người tạo nếu có trong roster. Không suy diễn quyền từ thứ tự thành viên hay tin nhắn. Xóa dữ liệu quyền khi lỗi tải, mất hiệu lực lịch sử hoặc reset phiên; không lưu quyền trong localStorage.
- Tab Quản lý hiển thị chính sách dự kiến và giải thích rõ rằng API hiện tại không cho thay đổi quyền. Không hiển thị nút quản trị giả và không gửi event chưa được giảng viên cung cấp.
- `server/group-role-policy.mjs`: bộ luật miền độc lập, chạy được trong Node và đã kiểm thử, **chưa kết nối WebSocket máy chủ giảng viên hoặc Media Server**. Không phải API có thể gọi từ trình duyệt. Cần tích hợp vào backend chính thức trước khi có thể cấp quyền, kick, duyệt hoặc xóa nhóm thật.
- Không thay đổi `package.json`, `package-lock.json`, Media Server hoặc giới hạn upload.

## Ma trận phân quyền

| Hành động | Trưởng nhóm | Đồng trưởng nhóm | Phó nhóm | Thành viên |
|---|---|---|---|---|
| Cấp/thu hồi đồng trưởng | Có | Không | Không | Không |
| Cấp/thu hồi phó nhóm | Có | Có (cấp thấp hơn) | Không | Không |
| Chuyển trưởng nhóm | Có | Không | Không | Không |
| Bật/tắt duyệt vào nhóm | Có | Không | Không | Không |
| Duyệt/từ chối yêu cầu | Có | Có | Có | Không |
| Kick | Đồng trưởng, phó, thường | Phó, thường | Thường | Không |
| Xóa nhóm | Có | Không | Không | Không |
| Tự rời nhóm | Phải chuyển quyền trước | Có | Có | Có |

Quyết định thiết kế: một trưởng nhóm, có thể nhiều đồng trưởng và phó nhóm; chuyển quyền thành công thì trưởng cũ trở thành đồng trưởng. Đồng trưởng được thu hồi quyền phó nhóm. Yêu cầu đang chờ không tự được chấp thuận khi tắt duyệt; quản trị viên xử lý thủ công hoặc người yêu cầu hủy. Kick không đồng nghĩa cấm tham gia lại; nếu bật duyệt thì người bị kick phải xin duyệt lại. Các quy tắc này có thể thay đổi theo yêu cầu môn học.

## Cần tích hợp tại backend giảng viên

Tài liệu Excel chỉ có CREATE_ROOM, JOIN_ROOM, OUT_ROOM, lịch sử và SEND_CHAT. `GET_ROOM_CHAT_MES` thật có `own`, `chatData`, `userList`, nhưng không có dữ liệu cấp đồng trưởng/phó, danh sách chờ hay chức năng quản trị. Không thể thực hiện phân quyền thật bằng cách chỉ sửa React.

1. Dùng ID phòng và ID tài khoản ổn định từ DB, không dùng tên phòng làm khóa quyền. Tạo bản ghi từ `createGroupPolicy(roomId, creatorId)` trong cùng transaction CREATE_ROOM. Di trú nhóm cũ từ owner và roster thực trong DB; chưa xác minh owner thì không cấp quyền. Dữ liệu quyền, yêu cầu tham gia, revision phải được lưu DB.
2. Với mỗi yêu cầu, xác thực session trên server, lấy actor ID từ session (không nhận actor trong payload), kiểm tra tài khoản mục tiêu tồn tại, tải và khóa bản ghi phòng hoặc dùng compare-and-swap với revision. Gọi `applyGroupCommand(state, actorId, {roomId, expectedRevision, type, ...})`. Ghi trạng thái mới và thay đổi membership trong cùng transaction; rollback nếu lỗi. Không dùng state do client gửi.
3. Tích hợp JOIN_ROOM, OUT_ROOM vào policy; kiểm tra `canAccessGroup` cho lịch sử, gửi, broadcast, tải media và mọi đường dẫn khác. Người chờ duyệt hoặc bị kick không được đọc/gửi. Không chỉ chặn ở UI. Khi xóa, đánh dấu tombstone và xóa/vô hiệu hóa bản ghi phòng, lịch sử, quyền truy cập media theo chính sách lưu giữ của server trong quy trình nhất quán. Không tái sử dụng ID phòng.
4. Bổ sung event mới (tên đề xuất, chưa tồn tại): GROUP_GET_ADMIN_STATE, GROUP_ADMIN_COMMAND, GROUP_ADMIN_CHANGED. Request có requestId, roomId, expectedRevision, type, targetId/role/enabled khi cần. Response xác nhận có requestId và roomId, revision mới hoặc mã lỗi. Chỉ gửi dữ liệu yêu cầu chờ cho người có quyền duyệt. Broadcast invalidation cho phiên thành viên bị tác động; cập nhật trạng thái trên mọi thiết bị và loại quyền khi kick/xóa. Từ chối truy cập tài nguyên kể cả khi client gửi trực tiếp qua WebSocket.
5. Sau khi giảng viên triển khai, thêm transport và giao diện thao tác dựa trên capability thật của máy chủ, xác nhận xóa/chuyển quyền, tải lại dữ liệu sau ACK và không tự động retry thao tác khi kết quả không rõ. Mọi lệnh quản trị phải kiểm tra quyền tại server, không chỉ dựa vào nhãn vai trò.

Các command reference: `join`, `cancel_join`, `leave`, `set_approval`, `approve`, `reject`, `set_role`, `transfer_owner`, `kick`, `delete`. Role enum: `owner`, `co_owner`, `deputy`, `member`. Trạng thái `deleted` của module là tombstone quyền; không tự xóa các bảng tin nhắn hoặc file của server thật. Các thao tác cấp quyền/kick chỉ nhắm đến cấp thấp hơn; cấp quyền mới cũng phải thấp hơn người cấp.

## Kiểm thử

`npm.cmd test`, `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd audit`. Test `groupRolePolicy.test.mjs` kiểm tra 49 cặp actor/target, thăng/giáng quyền, chống vượt quyền, chuyển trưởng nhóm, duyệt, xóa, truy cập, revision, dữ liệu `own` và Redux. Test mô phỏng chính sách không chứng minh backend giảng viên đã tích hợp. Kiểm tra giao diện thực bằng Windows và hai tài khoản; chỉ xác nhận chức năng quản trị thật khi backend thực thi và thử gửi trực tiếp các lệnh trái quyền bị từ chối.
