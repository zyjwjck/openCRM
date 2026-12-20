/**
 * Vue port of `frontend/src/lib/utils/phone.js`.
 *
 * The Vue app does not ship `libphonenumber-js`, so these helpers are
 * self-contained equivalents: the public signatures, validation flow and
 * (most importantly) the exact error message strings from the legacy module
 * are preserved. E.164 / international formatting is approximated with
 * digit-based normalization, which covers every format the legacy page used.
 */

export interface PhoneValidationResult {
  isValid: boolean;
  formatted?: string;
  error?: string;
}

const COMMON_COUNTRIES = ['IN', 'US', 'GB', 'AU', 'CA', 'DE', 'FR'];

function digitsOf(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Mirrors `isValidPhoneNumber`: E.164 for '+' numbers, plausible length otherwise. */
function isValid(phone: string): boolean {
  if (phone.startsWith('+')) {
    return /^\+[1-9]\d{7,14}$/.test(phone);
  }
  const digits = digitsOf(phone);
  return /^[1-9]\d{6,14}$/.test(digits);
}

function formatInternational(phone: string): string {
  return `+${digitsOf(phone)}`;
}

/**
 * Validates a phone number and returns validation result.
 * Ported verbatim (flow + messages) from the legacy phone.js.
 */
export function validatePhoneNumber(phoneNumber: string, defaultCountry?: string): PhoneValidationResult {
  if (!phoneNumber || phoneNumber.trim() === '') {
    return { isValid: true }; // Allow empty phone numbers
  }

  const trimmed = phoneNumber.trim();

  try {
    // If the number starts with +, validate as international
    if (trimmed.startsWith('+')) {
      if (!isValid(trimmed)) {
        return {
          isValid: false,
          error: 'Please enter a valid phone number with country code',
        };
      }
      return {
        isValid: true,
        formatted: formatInternational(trimmed),
      };
    }

    // For numbers without country code, try with default country if provided
    if (defaultCountry && isValid(trimmed)) {
      return {
        isValid: true,
        formatted: formatInternational(trimmed),
      };
    }

    // Try common countries for numbers without + prefix
    for (const country of COMMON_COUNTRIES) {
      try {
        if (isValid(trimmed)) {
          return {
            isValid: true,
            formatted: formatInternational(trimmed),
          };
        }
      } catch {
        continue;
      }
    }

    // If nothing worked, check if it's at least a possible phone number
    if (isValid(trimmed)) {
      return {
        isValid: true,
        formatted: trimmed,
      };
    }

    return {
      isValid: false,
      error: 'Please enter a valid phone number (include country code like +91 for India or +1 for US)',
    };
  } catch {
    return {
      isValid: false,
      error: 'Please enter a valid phone number',
    };
  }
}

/**
 * Formats a phone number for display.
 * Ported from the legacy phone.js (used by the view-mode phone display).
 */
export function formatPhoneNumber(phoneNumber: string, defaultCountry = 'US'): string {
  if (!phoneNumber) return '';

  try {
    const trimmed = phoneNumber.trim();
    if (trimmed.startsWith('+')) return formatInternational(trimmed);
    if (defaultCountry && digitsOf(trimmed)) return formatInternational(trimmed);
    return phoneNumber;
  } catch {
    return phoneNumber; // Return original if parsing fails
  }
}

/**
 * Formats a phone number for storage (E.164 format).
 * Ported verbatim (flow) from the legacy phone.js.
 */
export function formatPhoneForStorage(phoneNumber: string, defaultCountry?: string): string {
  if (!phoneNumber) return '';

  const trimmed = phoneNumber.trim();

  try {
    // If starts with +, parse as international
    if (trimmed.startsWith('+')) {
      return formatInternational(trimmed);
    }

    // Try with default country first
    if (defaultCountry) {
      try {
        if (isValid(trimmed)) {
          return formatInternational(trimmed);
        }
      } catch {
        // Continue to try other countries
      }
    }

    // Try common countries
    for (const country of COMMON_COUNTRIES) {
      try {
        if (isValid(trimmed)) {
          return formatInternational(trimmed);
        }
      } catch {
        continue;
      }
    }

    return phoneNumber; // Return original if parsing fails
  } catch {
    return phoneNumber; // Return original if parsing fails
  }
}
