export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function invalid(message) {
  throw new HttpError(422, message);
}

export function textField(value, label, max, required = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && !text) invalid(label + ' is required.');
  if (text.length > max) invalid(label + ' must be ' + max + ' characters or fewer.');
  return text || null;
}

export function decimal(value, label, { min = 0, max = 9999999999.99, scale = 2, optional = false } = {}) {
  if (optional && (value === undefined || value === '')) return null;
  const pattern = new RegExp('^\\d+(?:\\.\\d{1,' + scale + '})?$');
  const number = Number(value);
  if (typeof value !== 'string' || !pattern.test(value) || number < min || number > max) {
    invalid(label + ' must be between ' + min + ' and ' + max + ' with up to ' + scale + ' decimal places.');
  }
  return number;
}

export function id(value) {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value) || Number(value) < 1 || Number(value) > 4294967295) {
    throw new HttpError(404, 'Page not found.');
  }
  return Number(value);
}

export function dateRange(startValue, endValue) {
  const dates = [startValue, endValue || startValue];
  for (const value of dates) {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) invalid('Enter a valid date.');
    const parsed = new Date(value + 'T00:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      invalid('Enter a valid date.');
    }
  }
  if (dates[1] < dates[0]) invalid('The end date must be on or after the start date.');
  return dates;
}

export const roundMoney = amount => Math.round((amount + Number.EPSILON) * 100) / 100;
