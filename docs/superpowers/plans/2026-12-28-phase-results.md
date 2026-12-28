# Phase results Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xem mọi test theo giai đoạn ở Tiến trình và chọn biểu đồ ở Tổng quan.

**Architecture:** Tạo chuỗi đo từ các phiếu đã lưu. Hai trang dùng chung chuỗi và thành phần biểu đồ, chỉ lưu lựa chọn trong giao diện.

**Tech Stack:** JavaScript, React, CSS, node:test, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-phase-results-design.md`

## Global Constraints

Chạy ngoại tuyến. Giữ lịch, nháp và PDF. Không suy diễn ý nghĩa lâm sàng.

## Review Focus

- Số 0 là kết quả hợp lệ.
- Tách bên và đơn vị cho test trùng tên.
- Giữ test chỉ xuất hiện giữa giai đoạn.
- Kết quả dạng chữ giữ nguyên.
- Màn hình hẹp vẫn chọn được giai đoạn và đọc kết quả dài.

### Task 1: Chuỗi đo

- [ ] Tạo `tests/results.mjs`, đăng ký ở `tests/run.mjs`. Kiểm tra `assert.equal(rom.delta,10)`, `assert.equal(pain.delta,-3)` với Minh giai đoạn 1, thêm ca 0, chữ, một lần, khác bên, khác đơn vị.
- [ ] Chạy `node --test tests/results.mjs` xác nhận thiếu hàm.
- [ ] Tạo `src/domain/results.js`: `measurements(notes, phaseId)` trả mảng `{key,label,unit,points,delta}` theo ngày, lọc đúng mã giai đoạn nếu có. Chỉ tính chênh lệch cho các số so sánh được.
- [ ] Chạy lại kiểm thử chuỗi đo, yêu cầu tất cả đạt.

### Task 2: Hai trang

- [ ] Tạo `tests/results-ui.mjs`, đăng ký ở `tests/run.mjs`. Kiểm tra chọn ROM, bấm GĐ1, `assert.match(text,/Tăng 10°/)`, mở bốn lần đo, đổi giai đoạn, xem lịch sử và kiểm tra tràn ngang trên điện thoại.
- [ ] Chạy `npm test` xác nhận thiếu bộ chọn.
- [ ] Tạo `src/ui/Results.jsx` dùng chuỗi đo cho biểu đồ và chi tiết. Sửa `src/ui/Dashboard.jsx` để chọn test ở Tổng quan, chọn giai đoạn ở Tiến trình. Tạo `src/styles/results.css`, nhập vào `src/styles/index.css`.
- [ ] Chạy `npm test`, xem ảnh desktop và điện thoại. Không có kho Git trong thư mục này.
