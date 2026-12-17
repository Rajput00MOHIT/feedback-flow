import { parsePhoneNumberFromString } from 'libphonenumber-js';

export interface NormalizedPhone {
  valid: boolean;
  e164: string;
  countryCode: string | null;
  error?: string;
}

/**
 * Validates and normalizes international phone numbers to E.164 format.
 * Supports multi-region numbers; defaults to US if no '+' prefix is given and defaultCountry is provided.
 */
export function normalizePhoneNumber(
  raw: string,
  defaultCountry?: string
): NormalizedPhone {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { valid: false, e164: '', countryCode: null, error: 'Phone number is required' };
  }

  const parsed = parsePhoneNumberFromString(
    cleaned,
    (defaultCountry as any) || undefined
  );

  if (!parsed || !parsed.isPossible()) {
    return {
      valid: false,
      e164: cleaned,
      countryCode: null,
      error: `Invalid international phone number: ${cleaned}. Use E.164 format (e.g. +14155552671, +447911123456).`,
    };
  }

  return {
    valid: true,
    e164: parsed.number,
    countryCode: parsed.country || (parsed.countryCallingCode ? `+${parsed.countryCallingCode}` : null),
  };
}
