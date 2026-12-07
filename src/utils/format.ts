/**
 * Unified currency and signed-number formatters so negative values never print as "$-5,000",
 * negative zero (-0) never prints as "$-0", and zero values never print as "+$0" or "-0%".
 */
export function formatMoney(amount: number): string {
  const clean = Number.isFinite(amount) ? Math.round(amount) || 0 : 0;
  if (clean < 0) return `-$${Math.abs(clean).toLocaleString('en-US')}`;
  return `$${clean.toLocaleString('en-US')}`;
}

export function formatSignedMoney(amount: number): string {
  const clean = Number.isFinite(amount) ? Math.round(amount) || 0 : 0;
  if (clean === 0) return '$0';
  if (clean > 0) return `+$${clean.toLocaleString('en-US')}`;
  return `-$${Math.abs(clean).toLocaleString('en-US')}`;
}

export function formatSignedNumber(val: number): string {
  const clean = Number.isFinite(val) ? val || 0 : 0;
  if (clean === 0) return '0';
  return clean > 0 ? `+${clean}` : `${clean}`;
}
