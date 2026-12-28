// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
export const types = [
  "Initial Consultation Note",
  "Follow-up Note",
  "Phase Assessment",
  "End-of-Phase Report",
  "Treatment Completion Report",
];
export const PHASES = [
  ["pain", "Pain Management"],
  ["mobility", "Mobility and Stability"],
  ["loading", "Functional Loading"],
  ["strength", "Strength Training"],
  ["return", "Return to Activity"],
];
export const OLD_TYPES = {
  "Đánh giá ban đầu": types[0],
  "Ghi chú buổi điều trị": types[1],
  "Đánh giá giữa kỳ": types[2],
  "Báo cáo cuối kỳ": types[4],
};
export const isSamplePatient = (patient) =>
  typeof patient?.id === "string" && patient.id.startsWith("EV-DEMO");
export const phaseOf = (ph) => PHASES.findIndex(([k]) => k === ph.key);
const localizedNames = new Map([
  ["Pain Management", "Kiểm soát đau"],
  ["Mobility and Stability", "Vận động và ổn định"],
  ["Functional Loading", "Tải chức năng"],
  ["Strength Training", "Tăng sức mạnh"],
  ["Return to Activity", "Trở lại hoạt động"],
  ["Maintenance / Reassessment", "Duy trì và tái đánh giá"],
]);
export const phaseName = (name) => localizedNames.get(name) || name;
export function phaseLabel(ph) {
  const i = phaseOf(ph);
  return i >= 0
    ? "Giai đoạn " + (i + 1)
    : ph.key === "maintenance"
      ? "Duy trì / tái đánh giá"
      : "Giai đoạn khác";
}
