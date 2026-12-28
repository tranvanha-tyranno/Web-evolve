import { types } from './catalog.js';
import { fmt } from '../shared/format.js';

function validDate(value) {
  if (value == null || value === '') return true;
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}

export function validSchedule(value) {
  if (value == null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const { frequency, start, end } = value;
  return (frequency == null || frequency === '' || (Number.isInteger(frequency) && frequency >= 1 && frequency <= 21)) &&
    validDate(start) && validDate(end) && (!start || !end || start <= end);
}

export function visits(schedule) {
  if (!schedule?.start || !schedule.end || !schedule.frequency || !validSchedule(schedule)) return null;
  const days = (Date.parse(schedule.end) - Date.parse(schedule.start)) / 86400000 + 1;
  return Math.ceil(days * schedule.frequency / 7);
}

export function timing(schedule) {
  const { start, end, frequency } = schedule || {};
  return [start || end ? `${fmt(start)} – ${fmt(end)}` : '', frequency ? `${frequency} buổi/tuần` : ''].filter(Boolean).join(' · ');
}

export function snapshot(phase) {
  const {frequency = '', start = '', end = ''} = phase.schedule || {};
  return {id:phase.id, frequency, start, end};
}

export function actualVisits(patient, phase, until) {
  return patient.notes.filter(n => n.type === types[1] && n.phase === phase.id && (!until || n.date <= until)).length;
}
