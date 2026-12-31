import { ApiError } from "../../errors";

/**
 * Pre-hire contact filter for job free text (title/description).
 *
 * Contact details are revealed only after an accepted offer, so a job
 * post must not carry a phone number, email, payment handle or
 * messaging handle that lets either side bypass that. This is a
 * best-effort text filter, not proof: it covers plain, spaced and
 * spelled-out Indian mobile numbers, emails, handle-style tokens
 * (name@provider) and messaging links, while leaving ordinary pay,
 * timings, dates and pincodes alone.
 */

// name@provider covers both emails (name@example.com) and payment /
// messaging handles (name@provider). A spaced "@" ("2 helpers @
// 500/day") does not match.
const HANDLE_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z]{2,})*/;

const MESSAGING_LINK_PATTERN =
  /(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|whatsapp\.com\/|t\.me\/|telegram\.me\/)/i;

// "whatsapp me at @handle" without a link. A plain mention
// ("WhatsApp required for updates") is not contact details.
const MESSAGING_HANDLE_PATTERN = /whats\s?app(?:\s+me)?\s*(?:on|at|:|-)?\s*@[A-Za-z0-9._-]{3,}/i;

// Digit runs that may be a phone number: digits joined by spaces,
// dots, dashes or parentheses. Colons and slashes break a run, so
// timings ("9:30 to 5:30") and dates ("31/12/2026") stay clean.
const DIGIT_RUN_PATTERN = /\+?\(?\d[\d\s.()-]{6,}\d\)?/g;

function digitRunIsPhone(run: string): boolean {
  const digits = run.replace(/\D/g, "");
  // Indian mobile: 10 digits starting 6-9, optionally prefixed by
  // the country code (91 / +91) or a trunk 0.
  if (/^[6-9]\d{9}$/.test(digits)) return true;
  if (/^0[6-9]\d{9}$/.test(digits)) return true;
  if (/^91[6-9]\d{9}$/.test(digits)) return true;
  // Landline with STD code, e.g. 040-12345678: 11 digits starting
  // with 0 and an explicit separator, so a bare amount or pincode
  // run is not caught.
  if (/^0\d{10}$/.test(digits) && /[\s-]/.test(run)) return true;
  return false;
}

const NUMBER_WORDS = new Set([
  "zero", "oh", "one", "two", "three", "four", "five",
  "six", "seven", "eight", "nine"
]);

// Spelled-out numbers: seven or more number words in a row
// ("nine eight seven six five four three two one zero"). Ordinary
// prose rarely strings that many together.
function hasSpelledOutNumber(text: string): boolean {
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  let run = 0;
  for (const word of words) {
    run = NUMBER_WORDS.has(word) ? run + 1 : 0;
    if (run >= 7) return true;
  }
  return false;
}

export function containsContactDetails(text: string): boolean {
  if (!text) return false;
  if (HANDLE_PATTERN.test(text)) return true;
  if (MESSAGING_LINK_PATTERN.test(text)) return true;
  if (MESSAGING_HANDLE_PATTERN.test(text)) return true;
  for (const run of text.match(DIGIT_RUN_PATTERN) ?? []) {
    if (digitRunIsPhone(run)) return true;
  }
  return hasSpelledOutNumber(text);
}

export function assertNoContactDetails(...texts: Array<string | undefined>): void {
  if (texts.some((text) => text !== undefined && containsContactDetails(text))) {
    throw new ApiError(
      400,
      "CONTACT_DETAILS_NOT_ALLOWED",
      "Remove phone numbers, email addresses and messaging handles from the job text; " +
        "contact details are shared only after a hire is confirmed"
    );
  }
}
