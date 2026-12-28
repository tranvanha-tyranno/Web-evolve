# Evolve Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tách mã nguồn Evolve theo trách nhiệm, giữ giao diện và khả năng mở ngoại tuyến.

**Architecture:** ES modules, một phiên làm việc, một kho lưu cục bộ. Logic điều trị và dữ liệu báo cáo kiểm thử được độc lập với trình duyệt.

**Tech Stack:** JavaScript, esbuild, Node test, Playwright.

**Spec:** [Thiết kế A](../specs/2026-12-27-architecture-design.md)

## Global Constraints

Giữ `evolve-demo-v1`, `evolve-theme`, JSON cũ, PDF, tên tệp `dist/index.html` và ZIP dùng ngoại tuyến. Thư mục không có Git.

## Review Focus

Nháp cũ đúng người và giai đoạn. Không ghi đè dữ liệu lỗi. Điểm 0 vẫn hợp lệ. Giai đoạn có dữ liệu được bảo toàn. PDF đầy đủ khi mở bằng file://.

### 1. Lưu trữ và nghiệp vụ
- [ ] Lưu bản ZIP và dữ liệu kiểm thử hiện hành. Thêm `tests/domain.mjs` kiểm tra chuyển đổi `drafts`, dữ liệu lỗi, điểm 0, phạm vi nháp và rút ngắn lộ trình. Xác nhận kiểm thử chưa qua.
- [ ] Tạo `src/domain/`, `src/data/`, `src/application/` cho quy tắc ghi chú, giai đoạn, bài tập, hàm `normalizeData(raw)`, kho lưu và phiên làm việc. Chạy `node --test tests/domain.mjs`.

### 2. Giao diện và báo cáo
- [ ] Kiểm tra trình duyệt không có hàm xử lý toàn cục hoặc sự kiện viết trong HTML. Chuyển mã dựng giao diện sang `src/ui/`, nối sự kiện ở `src/main.js`. Tách báo cáo thành `src/reports/` (nội dung, in, PDF). Di chuyển CSS theo trách nhiệm.
- [ ] Cập nhật `build.mjs`, `index.html`, `package.json` để đóng gói ngoại tuyến và chạy kiểm thử độc lập. Chạy `npm run build` và `npm test`, so sánh ảnh, thử PDF ngoại tuyến và bản sao cũ, kiểm tra ZIP. Ghi hướng dẫn cho người bảo trì.
