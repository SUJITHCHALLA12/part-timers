/**
 * Normalise an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Accepts +91 / 91 / 0 prefixes and spaces or dashes. Returns null for
 * anything that is not a plausible Indian mobile (10 digits, 6-9 start).
 */
export function normalizeIndianMobile(input: string): string | null {
  const compact = input.replace(/[\s()-]/g, "");
  let digits: string;
  if (compact.startsWith("+91")) digits = compact.slice(3);
  else if (compact.startsWith("91") && compact.length === 12) digits = compact.slice(2);
  else if (compact.startsWith("0") && compact.length === 11) digits = compact.slice(1);
  else digits = compact;
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}
