const AADHAAR_RE = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/;
const BANK_CARD_RE = /\b(?:\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}|[A-Z]{4}0[A-Z0-9]{6})\b/;
const CREDENTIAL_RE = /\b(?:otp\s*(?:is|:)?\s*\d{4,8}|password\s*(?:is|:)\s*\S+|atm\s*pin\s*(?:is|:)?\s*\d{4,6}|cvv\s*(?:is|:)?\s*\d{3,4})\b/i;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /\b(?:\+?\d[\d\s\-]{7,}\d)\b/;

export function detectSensitiveDataInText(text: string): string[] {
  const input = (text || '').trim();
  if (!input) return [];
  const findings: string[] = [];
  if (AADHAAR_RE.test(input)) findings.push('Aadhaar Number');
  if (PAN_RE.test(input)) findings.push('PAN Number');
  if (BANK_CARD_RE.test(input)) findings.push('Bank Card / IFSC Code');
  if (CREDENTIAL_RE.test(input)) findings.push('Password / OTP / PIN');
  if (EMAIL_RE.test(input)) findings.push('Email Address');
  if (PHONE_RE.test(input) && !AADHAAR_RE.test(input)) findings.push('Phone Number');
  return findings;
}

export function detectSensitiveDataInFields(fields: Array<string | undefined | null>): string[] {
  const set = new Set<string>();
  for (const f of fields) {
    if (!f) continue;
    for (const item of detectSensitiveDataInText(f)) {
      set.add(item);
    }
  }
  return Array.from(set);
}
