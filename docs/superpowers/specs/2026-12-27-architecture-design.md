# Evolve · Tổ chức lại mã nguồn

Mục tiêu: thay kiến trúc phụ thuộc thứ tự script và biến toàn cục bằng các mô-đun có trách nhiệm riêng. Trải nghiệm nhập liệu, giao diện tiếng Việt, giao diện sáng/tối, dữ liệu cũ, xuất PDF và khả năng mở ZIP ngoại tuyến là tiêu chí bắt buộc.

## Lựa chọn

Người dùng chọn A: chỉ thay kiến trúc mã nguồn. B tổ chức lại cả luồng nhập liệu, C bổ sung máy chủ và tài khoản; hai hướng đó thay đổi cách vận hành đã chọn.

## Thiết kế

- Một điểm khởi động kết nối phiên làm việc, kho dữ liệu, các màn hình và các thao tác. Mã nguồn dùng ES modules; build gói script và CSS để bản phát hành mở qua file://. Không gắn hàm nghiệp vụ vào window hoặc dùng JavaScript trong thuộc tính HTML.
- Tách quy tắc hồ sơ, phạm vi nháp, chuyển giai đoạn, lưu ghi chú và bài tập khỏi DOM. Tách tạo nội dung báo cáo khỏi HTML và khâu tạo PDF. Chia giao diện theo tính năng, dùng chung hộp thoại và sự kiện.
- Dùng chung bước kiểm tra và chuyển đổi dữ liệu khi khởi động và nhập JSON. Giữ khóa evolve-demo-v1, evolve-theme; không ghi đè dữ liệu khi chuyển đổi thất bại. Giữ hồ sơ mẫu riêng.
- Kiểm tra bằng các kịch bản Chrome hiện có, kiểm thử nghiệp vụ bằng Node, so sánh ảnh, thử nhập JSON cũ và mở bản build ngoại tuyến. Giữ bản phát hành trước trong khi chuyển đổi.
