# Hướng dẫn triển khai Evolve lên VPS (Zero-Build)

Dự án đã được **build sẵn thư mục `dist/`** và cấu hình chạy bằng image chính thức (`node:24-alpine`, `nginx:1.27-alpine`). Trên VPS **không cần** `npm install`, `npm run build` hay `docker build`.

Cổng mặc định: **`18473`** (tránh trùng với các dịch vụ đang chạy trên cổng `80`, `443`, `3000`, `8080`, ...).

## Cách 1: Chạy bằng Docker Compose (khuyến nghị)

```bash
git clone https://github.com/tranvanha-tyranno/Web-evolve.git
cd Web-evolve
cp .env.example .env
docker compose up -d
```

Kiểm tra trạng thái:
```bash
docker compose ps
curl http://localhost:18473/api/health
```
Kết quả mong đợi: `{"ok":true,"db":"ok"}`.

Truy cập ứng dụng tại:
```
http://<IP-VPS>:18473
```
Nếu muốn dùng tên miền + HTTPS qua Nginx/Caddy có sẵn trên VPS, chỉ cần reverse proxy về `http://127.0.0.1:18473` (nhớ giữ header `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`) và đặt `COOKIE_SECURE=true` trong `.env`.

### Cập nhật phiên bản mới
```bash
git pull
docker compose restart
```
Dữ liệu SQLite nằm trong named volume `evolve_data`, không bị mất khi cập nhật hay khởi động lại container.

## Cách 2: Chạy trực tiếp bằng Node 24 (không cần Docker)
Không cần `npm install` (backend dùng built-in `node:http` & `node:sqlite`):
```bash
git clone https://github.com/tranvanha-tyranno/Web-evolve.git
cd Web-evolve
cp .env.example .env
node server/index.js
```
Mặc định server lắng nghe tại `http://0.0.0.0:18473` (có thể đổi qua biến `PORT`).

## Đăng nhập lần đầu
1. Mở ứng dụng trên trình duyệt.
2. Nhập mã truy cập quản trị viên (mã 1): `nguyentanbao`.
3. Vào mục **Quản trị** ở thanh bên trái để:
   - Xem thống kê hồ sơ, số ghi chú, dung lượng CSDL, phiên đang hoạt động.
   - Tạo thêm mã truy cập cho chuyên viên (`physio`) hoặc quản trị viên khác (`admin`).
   - Đổi mã (`Đổi mã`), khóa/mở hoặc xóa mã truy cập.
   - Xóa 2 hồ sơ mẫu (`EV-DEMO`, `EV-DEMO-FOOTBALL`) khi bắt đầu dùng hồ sơ thật.
   - Xem nhật ký bảo mật và đăng xuất các thiết bị khác.

> Khuyến nghị: sau khi đăng nhập thành công trên production, hãy đổi mã quản trị viên sang mã mạnh hơn trong mục **Quản trị → Đổi mã** nếu dịch vụ mở công khai trên Internet.

## Thư viện tài liệu chung

Quản trị viên vào **Quản lý → Thư viện tài liệu** để thêm, sửa hoặc xóa tài liệu. Mọi tài khoản đã đăng nhập có thể xem và tải. Chỉ đăng tài liệu được phép chia sẻ, không chứa thông tin bệnh nhân. Tệp có giới hạn 25 MB; nếu dùng thêm proxy bên ngoài, đặt giới hạn cho `/api/documents` ít nhất 26 MB để đủ chỗ cho biểu mẫu.

Tệp và mô tả nằm trong bảng `documents` của SQLite. Sao lưu toàn bộ cơ sở dữ liệu để giữ thư viện. Bản JSON xuất từ hồ sơ bệnh nhân không chứa tài liệu chung. Bản ngoại tuyến vẫn có danh mục nghiệm pháp trong mục **Thăm khám và đo lường**.

## Trợ lý AI chat ngay trên web (Base URL + API Key)

Không cần cài ứng dụng ngoài, bạn có thể chat nhập liệu trực tiếp tại mục **Trợ lý AI** trên giao diện web:
1. Đăng nhập quyền **admin**, mở **Quản trị → Cấu hình AI Chat (Base URL & API Key)**.
2. Điền **Base URL** (mọi endpoint tương thích OpenAI, ví dụ `https://api.openai.com/v1` hoặc cổng proxy của bạn), **Model** và **API Key**.
3. Bấm **Kiểm tra kết nối** rồi **Lưu cấu hình** (API Key được lưu phía máy chủ SQLite, không trả về trình duyệt).
4. Mở **Trợ lý AI** để gõ/dán ghi chú tiếng Việt — AI sẽ tự động gọi 16 tool (`quick_intake`, `quick_followup`, `batch_import_notes`, ...) và cập nhật thẳng vào hồ sơ đang mở.

## Kết nối AI ngoài (MCP Server)

Server tích hợp sẵn **Model Context Protocol (MCP)** không cần cài thêm package, chạy chung cổng `18473` tại endpoint `/mcp`. Mọi thao tác của AI đều kiểm tra schema qua `normalizeData`, xác thực bằng mã truy cập (`Authorization: Bearer <MA_TRUY_CAP>` hoặc `X-API-Key`) và ghi lại vào **Nhật ký hoạt động** (`mcp.*`).

### Streamable HTTP (khuyên dùng cho Claude, Cursor, Antigravity, v.v.)
```json
{
  "mcpServers": {
    "evolve": {
      "url": "http://<IP-VPS>:18473/mcp",
      "headers": {
        "Authorization": "Bearer <MA_TRUY_CAP>"
      }
    }
  }
}
```

### Stdio Proxy trên máy cá nhân (nếu ứng dụng AI chỉ hỗ trợ stdio)
```json
{
  "mcpServers": {
    "evolve": {
      "command": "node",
      "args": ["server/mcp-stdio.js"],
      "env": {
        "EVOLVE_URL": "http://<IP-VPS>:18473",
        "EVOLVE_ACCESS_CODE": "<MA_TRUY_CAP>"
      }
    }
  }
}
```
> Khuyến nghị: vào **Quản trị → Mã truy cập** tạo một mã riêng cho AI (chọn quyền `physio` nếu không muốn AI xóa hồ sơ, hoặc `admin` nếu muốn toàn quyền).

### 16 MCP Tools & 3 Prompts hỗ trợ nhập liệu siêu nhanh
**Tools nhập liệu 1 lệnh (khuyên dùng):**
- `quick_intake` — 1 lệnh tạo bệnh nhân mới (tự sinh mã) + lộ trình + lịch dự kiến + bài tập + phiếu khám ban đầu.
- `quick_followup` — 1 lệnh tìm bệnh nhân theo tên không dấu (`patientQuery`), ghi tái khám SOAP + NPRS/ROM/MMT + nhật ký bài tập, trả về độ thay đổi (`metricsDelta`). Hỗ trợ `saveAsDraft: true` để duyệt trước trên web.
- `batch_import_notes` — nhập hàng loạt nhiều ghi chú lịch sử trong 1 giao dịch nguyên tử.

**Tools chi tiết khác:**
- `get_clinical_catalog` — danh mục giai đoạn, loại ghi chú, loại chỉ số & đơn vị mặc định.
- `list_patients`, `get_patient`, `create_patient`, `update_patient`, `delete_patient` (`admin`).
- `update_rehab_plan`, `update_phase` — bật/tắt giai đoạn, duy trì, đặt lịch & tần suất buổi/tuần.
- `list_notes`, `create_or_update_note` — ghi/chỉnh sửa SOAP, NPRS, ROM/MMT/Special/Functional test.
- `get_metrics_summary` — tổng hợp chuỗi diễn tiến và `delta` các chỉ số.
- `create_or_update_program`, `record_exercise_tracking` — tạo chương trình bài tập và ghi nhật ký tập hằng ngày.

**3 Prompts mẫu có sẵn:** `quick_intake_from_text`, `quick_followup_from_text`, `draft_soap_for_review`.

## Sao lưu định kỳ (Cron)
```bash
chmod +x deploy/backup.sh
./deploy/backup.sh
```
Thêm vào `crontab -e` để tự động sao lưu lúc 02:00 mỗi ngày (tự xóa bản cũ hơn 30 ngày):
```cron
0 2 * * * cd /path/to/Web-evolve && /bin/sh deploy/backup.sh >> /var/log/evolve-backup.log 2>&1
```

## Đặt lại mã quản trị viên khẩn cấp (CLI)
```bash
docker compose exec api node server/cli.js reset-admin-code "MAT_KHAU_MOI_MANH"
```
(Nếu chạy không dùng Docker: `node server/cli.js reset-admin-code "MAT_KHAU_MOI_MANH"`.)

## Mẫu cấu hình HTTPS bằng Nginx trong Docker
Xem [deploy/nginx/default-ssl.conf](deploy/nginx/default-ssl.conf) nếu bạn muốn Nginx trong container xử lý SSL trực tiếp. Lưu ý đổi `include /etc/nginx/security-headers.inc;` khớp đường dẫn mount trong `docker-compose.yml`.
