const decimal = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;

function parseReading(row) {
  let value = String(row.value ?? '').trim();
  let unit = String(row.unit ?? '').trim();
  // Older notes store the scale inside the result, e.g. 4/5 instead of 4 + /5.
  const grade = value.match(/^(\d+(?:[.,]\d+)?[+-]?)\s*(\/(?:5|10|100))$/);
  if (grade && (!unit || unit === grade[2])) {
    [, value, unit] = grade;
  }
  if (unit === 'độ') unit = '°';
  const number = decimal.test(value) ? Number(value.replace(',', '.')) : null;
  return { value, unit, number: Number.isFinite(number) ? number : null };
}

// Supply patient.notes in storage order, so two notes on one date stay in entry order.
export function measurements(notes, phaseId) {
  const rows = new Map();
  const ordered = notes.filter(n => !phaseId || n.phase === phaseId)
    .sort((a,b) => a.date.localeCompare(b.date));

  function append(key, label, unit, point) {
    if (!rows.has(key)) rows.set(key, {key, label, unit, points: []});
    rows.get(key).points.push(point);
  }

  for (const {date, pain, objective} of ordered) {
    if (Number.isInteger(pain)) {
      append('nprs', 'Mức độ đau · NPRS', '/10', {date, value: String(pain), number: pain});
    }
    for (const row of objective || []) {
      const {value, number, unit} = parseReading(row);
      if (!value) continue;
      const fields = [row.kind, row.side, row.name].map(v => String(v ?? '').trim());
      if (fields[1] === '—') fields[1] = '';
      const key = JSON.stringify([...fields, unit]);
      append(key, fields.filter(Boolean).join(' · ') || 'Chưa đặt tên', unit, {date, value, number});
    }
  }
  const results = [...rows.values()];
  for (const row of results) {
    const {points} = row;
    row.numeric = points.every(p => p.number !== null);
    row.delta = points.length > 1 && points[0].number !== null && points.at(-1).number !== null
      ? Number((points.at(-1).number - points[0].number).toPrecision(12)) : null;
  }
  return results.sort((a,b) => Number(b.key === 'nprs') - Number(a.key === 'nprs'));
}
