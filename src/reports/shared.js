// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
export const EVOLVE_FOOTER = [
  [
    "Phòng Khám & Trị Liệu Evolve",
    "Tầng 15 – Tòa nhà The Heritage",
    "198 Nguyễn Thị Minh Khai, Quận 3",
    "TP. Hồ Chí Minh, Việt Nam",
  ],
  [
    "www.phongkhamevolve.com",
    "info@phongkhamevolve.com",
    "Hotline - VN/ENG: (+84) 966 347 346",
  ],
];
export const REPORT_NAMES = [
  "Initial Consultation Report",
  "Follow-up Session Report",
  "Phase Assessment Report",
  "End-of-Phase Report",
  "Treatment Completion Report",
];
export const REPORT_VI = [
  "Báo cáo đánh giá ban đầu",
  "Báo cáo buổi điều trị",
  "Báo cáo đánh giá giai đoạn",
  "Báo cáo kết thúc giai đoạn",
  "Báo cáo kết thúc điều trị",
];
export const valueText = (v) =>
  v === null || v === undefined || String(v).trim() === "" ? "—" : String(v);
export function measurementConditions(note) {
  return (note.objective || []).filter(row=>row.context?.trim()).map(row=>
    `Điều kiện đo · ${[row.kind,row.name,row.side==='—'?'':row.side].filter(Boolean).join(' · ')}: ${row.context.trim()}`);
}
