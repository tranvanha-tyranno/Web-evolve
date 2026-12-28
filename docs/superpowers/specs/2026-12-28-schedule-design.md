# Evolve · Lịch phục hồi và giao diện toàn bộ hồ sơ

Chuyên viên cần thấy kế hoạch, diễn tiến và thao tác tiếp theo khi mở hồ sơ. Dùng bản xuất giả lập ngày 28/12/2026 từ https://evolve-clinical-notes.dappledgiant256.chatgpt.site/ (2 hồ sơ, 25 phiếu). Lịch của Minh là phần bổ sung cho mẫu, không nhân đôi hồ sơ hoặc thay dữ liệu đã nhập.

## Lựa chọn

Chỉ đọc lịch giữ phiếu ngắn nhưng không lập lịch mới được. Người dùng chọn xem và chỉnh lịch. Mở lịch từ khám ban đầu và tiến trình, nhập số buổi/tuần và hai mốc dự kiến theo giai đoạn, xem số buổi đã ghi, giữ lịch khi lưu phiếu. Không tự chuyển trạng thái khi tới hạn. Theo nguồn: 1–21 buổi/tuần, làm tròn lên theo số ngày gồm cả hai đầu. Cho phép lịch chưa đủ trường.

## Giao diện và tương thích

Thanh bên xanh đậm, thông tin hồ sơ dễ thấy, tác vụ chính theo trạng thái. Trang đầu đặt tiến độ cạnh điểm đau và ba ghi chú mới nhất bên dưới. Đồng bộ cả 11 mục, hộp thoại, biểu mẫu SOAP, chế độ tối, hiển thị một cột trên điện thoại, chữ lớn và thao tác lưu dễ tiếp cận. Giữ PDF, JSON và ZIP chạy ngoại tuyến. Đề xuất kỹ thuật: tiếp tục dùng React, esbuild và lưu cục bộ. Đọc dữ liệu cũ thiếu lịch, giữ nguyên nháp, chỉ bổ sung lịch mẫu khi nhận diện đúng hồ sơ mẫu chưa sửa.
