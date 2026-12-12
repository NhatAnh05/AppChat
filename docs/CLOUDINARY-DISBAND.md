# LyraChat: nhận media offline và giải tán nhóm

## A. Cloudinary (không phải sửa server chat)
Tất cả tệp mới (ảnh/GIF, video, tài liệu, ghi âm) được tải lên Cloudinary bằng HTTPS. Frontend dùng endpoint `image/upload`, `video/upload` (kể cả audio), hoặc `raw/upload` (tài liệu). Sau khi upload thành công, URL HTTPS, tên, loại và dung lượng được đóng gói vào `[[LYRA_MEDIA_V1]]` rồi gửi qua SEND_CHAT hiện tại. Khi người nhận đăng nhập, lịch sử chat trả URL; việc xem/tải không cần người gửi online. Cả hai dùng bản frontend mới. Tin nhắn cũ Base64/P2P vẫn đọc được, nhưng P2P cũ không tự chuyển lên cloud; người gửi cần gửi lại tệp nếu muốn lưu cloud. WebRTC gọi thoại/video không thay đổi.

### Cài đặt
1. Đăng ký Cloudinary: https://cloudinary.com/users/register_free . Trong Console, chọn product environment và lấy Cloud name.
2. Settings > Upload > Upload presets: tạo preset (ví dụ `lyra_chat_upload`), Signing mode = Unsigned. Dùng định danh ngẫu nhiên, không ghi đè, không transformation làm đổi nội dung gốc; giới hạn định dạng, kích thước và quota nếu môi trường hỗ trợ. Dùng môi trường riêng cho lớp học, không chia sẻ preset với ứng dụng production.
3. Nếu cần nhận PDF/ZIP trên gói Free, kiểm tra Product environment > Security > Allow delivery of PDF and ZIP files. Chỉ bật khi cần và dùng tệp thử nghiệm an toàn.
4. Tại thư mục `package.json`, sao chép `.env.local.example` thành `.env.local` (không commit):

```dotenv
VITE_CLOUDINARY_CLOUD_NAME=ten_cloud_cua_ban
VITE_CLOUDINARY_UPLOAD_PRESET=lyra_chat_upload
VITE_CLOUDINARY_PUBLIC_MEDIA=1
# Chỉ bật sau khi backend thật hỗ trợ:
# VITE_GROUP_DISBAND_EVENT=GROUP_DISBAND
```
5. Node.js phù hợp với Vite 8 (khuyến nghị Node 22 LTS bản mới), `npm ci`, `npm run dev`. Dừng và khởi động lại Vite khi sửa env. Không cần `npm run media`.

Ứng dụng giới hạn 25 MiB/tệp và 20 tệp/album; giới hạn gói Cloudinary có thể thấp hơn tùy loại. Nếu bị HTTP 400/413/401, kiểm tra preset, định dạng, kích thước, quota và quyền delivery. Không gửi lại P2P ngầm khi upload lỗi. Không báo gửi thành công chỉ vì upload đã xong: còn cần SEND_CHAT. Upload xong nhưng hủy gửi hoặc server chat lỗi có thể tạo tệp mồ côi; quản lý/dọn tệp trong Cloudinary Console theo chính sách lưu trữ và không xóa tệp đang dùng.

### Bảo mật và giới hạn
Đây là tích hợp **unsigned/public chỉ phù hợp demo với dữ liệu không nhạy cảm**, cần opt-in rõ bằng `VITE_CLOUDINARY_PUBLIC_MEDIA=1`. URL công khai có thể được người có link tải ngay cả sau khi rời/giải tán nhóm. Preset cũng có thể bị dùng ngoài ứng dụng, ảnh hưởng quota. Không có API secret trong frontend. Kiểm tra quyền nhóm trước upload không thay thế kiểm soát truy cập CDN. Production cần backend xác thực, upload có chữ ký, private/authenticated assets, URL cấp theo quyền hiện hành và TTL, quota/chống lạm dụng, quản lý xóa/retention. Không dùng URL public cho chat mật. Backend thầy phải lưu được đầy đủ chuỗi media trong lịch sử; không có cam kết lưu vĩnh viễn.

Tài liệu chính thức:
- https://cloudinary.com/documentation/client_side_uploading
- https://cloudinary.com/documentation/upload_presets
- https://cloudinary.com/documentation/image_upload_api_reference
- https://cloudinary.com/documentation/control_access_to_media

## B. Giải tán nhóm (bắt buộc tích hợp backend thật)
Repo này không có source hoặc quyền ghi DB của server `wss://chat.longapp.io.vn/chat/chat`. API hiện được mô tả trong repo không có lệnh giải tán. Không dùng OUT_ROOM, không thêm cờ localStorage để giả lập xóa, không tự đoán lệnh trên nhóm thật.

Đã bổ sung `server/group-disband-handler.mjs`: module handler tích hợp vào WebSocket router hiện hữu của giảng viên, KHÔNG phải server chat độc lập và không tự chạy với Vite. Backend lấy actor ID từ phiên đã xác thực, không lấy từ dữ liệu client. Handler chỉ trả success sau commit, từ chối thành viên/người ngoài, có receipt idempotency và transactional outbox để thông báo thành viên. Cần triển khai repository theo schema DB thật.

### Hợp đồng WebSocket
Request: `{"action":"onchat","data":{"event":"GROUP_DISBAND","data":{"name":"Team","requestId":"uuid"}}}`

ACK thành công: `{"event":"GROUP_DISBAND","status":"success","data":{"name":"Team","requestId":"uuid","deleted":true}}`

ACK lỗi: `{"event":"GROUP_DISBAND","status":"error","mes":"Forbidden","data":{"name":"Team","requestId":"uuid"}}`

Push đến các thành viên sau commit: `{"event":"GROUP_DISBANDED","status":"success","data":{"name":"Team","deleted":true}}`. Frontend chỉ coi push là tín hiệu đọc lại API lịch sử; khi server trả từ chối quyền/Room not found thì xóa hội thoại, lịch sử Redux và unread. Không nhận push từ nội dung SEND_CHAT. Không tái sử dụng tên/phòng đã giải tán với giao thức chỉ định danh bằng tên.

### Tích hợp repository
`handleGroupDisband({actorId, payload, repository})` trả frame ACK. Gắn vào router xác thực; dùng đúng event GROUP_DISBAND. `repository.transaction(async tx=>...)` phải commit trước khi resolve; rollback nếu throw. Các phương thức tx:
- `findReceiptForUpdate(actorId, requestId)` khóa idempotency key kể cả key chưa tồn tại (unique key + transaction/serializable hoặc advisory lock); trả receipt cũ hoặc null.
- `findRoomForUpdate(name)` tra tên canonical và khóa phòng thật, trả `{id,name,ownerId,memberIds,deleted}` (ID dạng string ổn định; danh sách thành viên lấy DB).
- `markRoomDisbanded(roomId, actorId)` soft-delete/tombstone phòng, vô hiệu hóa membership, invite, quyền đọc/gửi/join và history/media authorization trong cùng giao dịch; có thể purge dữ liệu theo retention. Không xóa Cloudinary public URL tự động.
- `saveReceipt(actorId, requestId, {requestName,name,roomId})` ghi unique receipt trong cùng giao dịch.
- `enqueueOutbox({recipientIds,frame})` lưu outbox cùng DB; dispatcher server gửi frame tới các phiên xác thực của từng recipient sau commit, retry khi lỗi.

Mọi handler CREATE_ROOM/JOIN_ROOM/OUT_ROOM/SEND_CHAT/GET_ROOM_CHAT_MES/GET_USER_LIST phải tôn trọng trạng thái deleted, không broadcast tới người ngoài, kiểm tra membership phía server. Không cho owner OUT_ROOM. Nên ràng buộc UNIQUE(room_id,user_id). Đây là trách nhiệm backend; handler không tự thay đổi các endpoint khác. Sau khi giảng viên tích hợp và thử trên nhóm test, bật `VITE_GROUP_DISBAND_EVENT=GROUP_DISBAND`. Nếu không bật, nút giải tán vẫn khóa.

## C. Test thực tế (chưa chạy với tài khoản thật)
- Dùng A và B trên hai browser profile; B logout. A gửi ảnh/video/ghi âm/tài liệu nhỏ dưới giới hạn. A logout; B login và mở/tải tệp từ lịch sử. F5 và kiểm tra lại. Tương tự với nhóm A/B, C ngoài nhóm không nhận lịch sử hoặc notification trên app. Không thử với dữ liệu nhạy cảm.
- Thử preset sai, offline mạng, hủy upload, file rỗng, vượt kích thước, album nhiều tệp; không phát sinh tin nhắn thành công giả. Kiểm tra lỗi server chat sau khi upload.
- Sau tích hợp backend: A tạo nhóm test, B tham gia; B chỉ rời, C không giải tán; A giải tán. A/B không đọc/gửi/join lại được, nhóm biến mất sau ACK/refresh; giả lập DB rollback và replay request ID. Không dùng nhóm thật cần giữ.
- `npm test`, `node --experimental-strip-types --test tests/cloudinaryDisband.test.mjs`, `npm run build`.
