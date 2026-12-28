import { catalog as templates, refs, regions, levels, stages } from "../data/tests.js";
export { refs, regions, levels, stages };

// The source uses one generic repetitions label across three distinct exercises.
const repetitions = new Map([
  ["strength-press", "Đẩy / kéo chi trên"],
  ["strength-legpress", "Đẩy chân"],
  ["strength-squatstrength", "Squat"],
]);
export const catalog = templates.map((test) => {
  const exercise = repetitions.get(test.id);
  if (!exercise) return test;
  return {
    ...test,
    rows: test.rows.map((row) =>
      row.name === "Repetitions recorded"
        ? { ...row, name: `${exercise} · Repetitions`, viName: `${exercise} · Số lần` }
        : row,
    ),
  };
});

export function stageFor(tab, key) {
  if (tab === "initial") return "initial";
  return tab === "phase" && stages.some(([id]) => id === key) ? key : "";
}

export function fold(value) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

const measureKey = (row) => JSON.stringify([row.kind, row.name.trim(), row.side, row.unit.trim()]);

export function copyMeasurements(rows, previous) {
  const seen = new Set(rows.map(measureKey));
  const result = rows.slice();
  for (const row of previous) {
    const key = measureKey(row);
    if (seen.has(key)) continue;
    result.push({ ...row, value: "", context: "" });
    seen.add(key);
  }
  return result;
}

export function appendMeasurements(rows, selected) {
  const seen = new Set(rows.map(measureKey));
  const result = rows.slice();
  for (const test of catalog) {
    test.rows.forEach(({ name, viName, side, unit }, i) => {
      if (!selected.has(`${test.id}:${i}`)) return;
      const row = {
        kind: test.group,
        name: viName || name,
        side,
        unit,
        value: "",
        context: "",
        testId: test.id,
        source: test.src,
        contextHint: test.context,
      };
      if (seen.has(measureKey(row)) || seen.has(measureKey({ ...row, name }))) return;
      result.push(row);
      seen.add(measureKey(row));
      seen.add(measureKey({ ...row, name }));
    });
  }
  return result;
}
