# Evolve · Clinical Notes — nhập liệu tập trung

Mục tiêu: dựng lại toàn bộ giao diện https://evolve-clinical-notes.dappledgiant256.chatgpt.site/ cho chuyên viên vật lý trị liệu. Ưu tiên ghi SOAP và nhận biết đúng bệnh nhân. Bản demo dùng dữ liệu giả lập lưu tại trình duyệt, không có máy chủ hồ sơ.

## Lựa chọn

A giữ ba cột gốc, tiện xem nhiều thông tin nhưng làm hẹp biểu mẫu. Người dùng duyệt B: mở trực tiếp biểu mẫu rộng, thu gọn danh sách và chỉ số, mở lộ trình ở bảng phụ. Giữ nhận diện Evolve. Dùng lại dữ liệu và logic trình duyệt của bản mẫu, dựng mới lớp trình bày. Không phụ thuộc trang gốc lúc chạy.

## Trải nghiệm

Thanh điều hướng gọn, tên và mã bệnh nhân luôn dễ nhận biết, tìm kiếm và tạo hồ sơ trong ngăn bệnh nhân. Các mục khám ban đầu, giai đoạn, kết thúc và lịch sử truy cập trực tiếp. Thông tin buổi khám, nháp tự lưu, điểm đau, mục đo, nhận định, kế hoạch và lưu nằm trên trang ghi chú. Xem chỉ số, diễn tiến đau, 5 giai đoạn và duy trì trong bảng phụ. Giữ bài tập, theo dõi hằng ngày, đánh giá, báo cáo từng giai đoạn và cả đợt, in/tải PDF, sao lưu và nhập JSON, hai hồ sơ mẫu.

Áp dụng [UI Designer](https://github.com/msitarzewski/agency-agents/blob/main/design/design-ui-designer.md) và [UX Architect](https://github.com/msitarzewski/agency-agents/blob/main/design/design-ux-architect.md): hệ màu xanh Evolve, phông hỗ trợ tiếng Việt, khoảng cách bội 4px, trạng thái focus rõ, tương phản AA, sáng/tối/hệ thống, giảm chuyển động. Trên điện thoại xếp biểu mẫu một cột, giữ bảng rộng trong vùng cuộn riêng.
