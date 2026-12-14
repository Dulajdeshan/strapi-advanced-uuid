/**
 * Helpers shared by the admin panel and the server, so both sides generate and
 * validate values the same way.
 */
import RandExp from 'randexp';
import { v4, validate as isUUID } from 'uuid';

export const PLUGIN_ID = 'strapi-advanced-uuid';
export const CUSTOM_FIELD_UID = `plugin::${PLUGIN_ID}.uuid`;

// Characters Strapi accepts in a `uid` attribute when it has no `regex` of its own
export const STRAPI_UID_PATTERN = '[A-Za-z0-9-_.~]*';

// Upper bound for open-ended quantifiers (`*`, `+`, `{n,}`) when generating values
const MAX_REPETITION = 16;
// How many candidates to try before giving up on a format
const MAX_ATTEMPTS = 25;

export type UUIDOptions = {
  uuidFormat?: string;
  disableAutoFill: boolean;
  disableRegenerate: boolean;
};

export const getOptions = (attribute?: { options?: Record<string, unknown> } | null): UUIDOptions => {
  const options = attribute?.options ?? {};
  const uuidFormat = typeof options['uuid-format'] === 'string' ? options['uuid-format'].trim() : '';

  return {
    uuidFormat: uuidFormat || undefined,
    disableAutoFill: options['disable-auto-fill'] === true,
    disableRegenerate: options['disable-regenerate'] === true,
  };
};

const isEscaped = (text: string, index: number) => {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i -= 1) backslashes += 1;
  return backslashes % 2 === 1;
};

/**
 * Removes a leading `^` and a trailing (unescaped) `$`, so the format can be
 * anchored once as a whole: `^(?:format)$`.
 */
export const stripAnchors = (format: string) => {
  let core = format.trim();
  if (core.startsWith('^')) core = core.slice(1);
  if (core.endsWith('$') && !isEscaped(core, core.length - 1)) core = core.slice(0, -1);
  return core;
};

/**
 * Compiles a format into an anchored regular expression, or returns `null` when
 * the format isn't a valid pattern.
 *
 * Validation has always been case-insensitive, so the `i` flag is kept by default.
 */
export const compileFormat = (format: string, flags = 'i'): RegExp | null => {
  try {
    return new RegExp(`^(?:${stripAnchors(format)})$`, flags);
  } catch {
    return null;
  }
};

export const isValidFormat = (format?: string | null) => !format || compileFormat(format) !== null;

/**
 * Generates a UUID v4, or a random value matching `format` when one is given.
 * Returns `null` when the format is invalid or no matching value can be generated.
 */
export const generateUUID = (format?: string | null): string | null => {
  if (!format) return v4();

  const pattern = compileFormat(format, '');
  const validator = compileFormat(format);
  if (!pattern || !validator) return null;

  try {
    const generator = new RandExp(pattern);
    generator.max = MAX_REPETITION;

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const value = generator.gen();
      if (validator.test(value)) return value;
    }
  } catch {
    // Unsupported pattern
  }

  return null;
};

/**
 * Checks a value against the field's format (or against the UUID syntax when
 * no format is set). Empty values are considered valid; `required` is enforced by Strapi.
 */
export const isValidUUIDValue = (format: string | null | undefined, value: unknown): boolean => {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string') return false;
  if (!format) return isUUID(value);

  const validator = compileFormat(format);
  return validator ? validator.test(value) : false;
};

/**
 * The pattern Strapi's own `uid` validator uses for the field (server and admin).
 * Without it, Strapi only accepts `[A-Za-z0-9-_.~]` on publish, so formats with
 * other characters (`/`, spaces, `#`, ...) could never be published.
 *
 * Values matching the old character set stay accepted so existing entries can
 * still be published. The plugin checks the format itself.
 */
export const toStrapiUIDRegex = (format: string) =>
  `^(?:(?:${stripAnchors(format)})|${STRAPI_UID_PATTERN})$`;
