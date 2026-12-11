# P4 – Đợt 2: công cụ media

Áp dụng trên AppChat.zip có P4 đợt 1. Không sửa API giảng viên, Media Server, dependencies hoặc package-lock.json.

## Tính năng
- P4.28–30: XHR báo tiến độ truyền byte (0–99%); chỉ báo 100% sau khi API xác nhận. Hủy request đang chạy và dừng các tệp chưa tải; thử lại từng tệp lỗi, giữ kết quả đã tải thành công. Upload tuần tự, không tăng mức đồng thời. Hủy/loại bỏ không xóa tệp đã lưu trên server. Không tự gửi lại SEND_CHAT khi thiếu ACK.
- P4.31, P4.102: chọn ảnh/video/GIF/tệp, xem thumbnail/metadata, bỏ từng tệp trước khi gửi; dán/kéo thả cũng mở bảng chuẩn bị. Ghi âm vẫn có trình nghe thử, sau đó dùng chung bảng upload.
- P4.32: chú thích tối đa 1000 ký tự trong envelope media V1 có sẵn; kiểm tra giới hạn 10000 ký tự sau mã hóa nội dung và reply trước SEND_CHAT. Client cũ đọc envelope V1; không có API mới.
- P4.33: HD giữ nguyên bytes. Tiêu chuẩn nén JPEG bằng canvas, cạnh dài tối đa 1600 px, chất lượng 0.82; giữ bản gốc nếu nén không nhỏ hơn. Không chuyển mã GIF/PNG/WebP để tránh mất animation hoặc alpha.
- P4.34: tạo ZIP32 không nén, UTF-8, CRC32, tên tệp không chứa đường dẫn, giới hạn 100 MiB/20 tệp, chỉ media cùng origin; tải qua xác thực hiện tại. Không lưu ZIP lên server.
- P4.35: xem TXT/CSV dạng văn bản an toàn tối đa 1 MiB; PDF tối đa 25 MiB bằng trình xem PDF native của trình duyệt, kiểm tra MIME và chữ ký PDF. Có phương án mở PDF/tải tệp nếu viewer không khả dụng. Không render HTML từ tài liệu.
- P4.36–37: phân tích waveform thật theo peak các kênh âm thanh khi người dùng yêu cầu; chỉ tải waveform media cùng origin, hỗ trợ tốc độ 0.75–2x. Nếu decode lỗi, giữ trình phát native.
- P4.38: camera trong composer, ảnh JPEG, quay WebM/MP4 tối đa 120 giây và 25 MiB, tùy chọn microphone. Cần HTTPS/localhost, quyền camera và codec trình duyệt. Dừng track khi đóng, đổi phiên hoặc đổi chế độ camera.

## Giới hạn và kiểm thử
- Tối đa 20 tệp/lượt, 25 MiB/tệp; không thay đổi giới hạn lưu trữ hoặc concurrent upload của server. 100 MiB chỉ áp dụng cho thao tác tạo ZIP ở trình duyệt, không phải quota gửi.
- Tệp đã upload trước khi hủy có thể tồn tại trên server; không có API xóa tệp tương ứng. Retry upload khi phản hồi mất có thể tạo tệp lưu trữ dư, không tự gửi tin trùng.
- 357 test (351 cũ + 6 mới) đạt trên Node 22.16.0 với --experimental-strip-types. TypeScript tsc -b và ESLint src + test mới đạt. ZIP được kiểm tra độc lập bằng Python zipfile.
- Build Vite Linux chưa đạt do thiếu Rolldown native binding. Chưa chạy kiểm thử trình duyệt, camera/mic, mạng thực tế hoặc hai tài khoản trên server giảng viên. Cần kiểm tra Windows: npm.cmd test; npm.cmd run lint; npm.cmd run build; npm.cmd audit.
- Kiểm thử thực tế: chọn 20/21 tệp; hủy khi đang tải; thử lại tệp lỗi; bỏ tệp; HD/nén JPEG; chú thích tiếng Việt và emoji; xác nhận phía nhận; ZIP và PDF/TXT/CSV; waveform và tốc độ; camera/mic; đổi hội thoại/đăng xuất khi upload. Với media liên thiết bị cần HTTPS cùng origin và gateway xác thực đúng; local-media chỉ dùng tệp mẫu trên cùng máy.
