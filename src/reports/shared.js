// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
export const EVOLVE_FOOTER = [
  [
    "Phòng Khám & Trị Liệu Evolve",
    "15th Floor – The Heritage Building",
    "198 Nguyen Thi Minh Khai, District 3",
    "Ho Chi Minh, Vietnam",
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
  "Báo cáo kết thúc đợt điều trị",
];
export const valueText = (v) =>
  v === null || v === undefined || String(v).trim() === "" ? "—" : String(v);
