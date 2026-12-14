import {
  compileFormat,
  generateUUID,
  getOptions,
  isValidFormat,
  isValidUUIDValue,
  stripAnchors,
  toStrapiUIDRegex,
} from '../shared/uuid';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('getOptions', () => {
  it('reads the field options', () => {
    expect(
      getOptions({
        options: { 'uuid-format': ' ^A$ ', 'disable-auto-fill': true, 'disable-regenerate': true },
      })
    ).toEqual({ uuidFormat: '^A$', disableAutoFill: true, disableRegenerate: true });
  });

  it('has defaults', () => {
    expect(getOptions(undefined)).toEqual({
      uuidFormat: undefined,
      disableAutoFill: false,
      disableRegenerate: false,
    });
    expect(getOptions({ options: { 'uuid-format': '' } }).uuidFormat).toBeUndefined();
  });
});

describe('stripAnchors', () => {
  it.each([
    ['^abc$', 'abc'],
    ['abc', 'abc'],
    ['^abc', 'abc'],
    ['abc\\$', 'abc\\$'],
    ['abc\\\\$', 'abc\\\\'],
  ])('%s → %s', (format, expected) => {
    expect(stripAnchors(format)).toBe(expected);
  });
});

describe('generateUUID', () => {
  it('generates a UUID v4 without a format', () => {
    expect(generateUUID()).toMatch(UUID_V4);
    expect(generateUUID(null)).toMatch(UUID_V4);
  });

  it.each([
    '^SKU-[0-9]{6}$',
    '[A-Z]{3}[0-9]{3}',
    '(foo|bar)-[0-9]{2}',
    '^INV/[0-9]{4}$',
    '[a-z]+',
    '\\d{4}-\\w{2}',
    // #130: `{5, 8}` is literal text in a JavaScript regex, not a quantifier
    '[1-9]{1}[0-9]{5, 8}',
  ])('generates values that match %s', (format) => {
    for (let i = 0; i < 20; i += 1) {
      const value = generateUUID(format);
      expect(value).not.toBeNull();
      expect(isValidUUIDValue(format, value)).toBe(true);
    }
  });

  it('returns null for an invalid format', () => {
    expect(generateUUID('[a-z')).toBeNull();
  });

  it('limits open-ended repetitions', () => {
    for (let i = 0; i < 20; i += 1) {
      expect((generateUUID('a+') as string).length).toBeLessThanOrEqual(17);
    }
  });
});

describe('isValidUUIDValue', () => {
  it('accepts empty values', () => {
    expect(isValidUUIDValue('^A$', '')).toBe(true);
    expect(isValidUUIDValue(undefined, null)).toBe(true);
  });

  it('checks UUIDs when there is no format', () => {
    expect(isValidUUIDValue(undefined, '1b4e28ba-2fa1-41d2-883f-0016d3cca427')).toBe(true);
    expect(isValidUUIDValue(undefined, 'not-a-uuid')).toBe(false);
  });

  it('anchors the whole format, including alternations', () => {
    expect(isValidUUIDValue('foo|bar', 'foo')).toBe(true);
    expect(isValidUUIDValue('foo|bar', 'foobar')).toBe(false);
    expect(isValidUUIDValue('^SKU-[0-9]{2}$', 'SKU-12')).toBe(true);
    expect(isValidUUIDValue('^SKU-[0-9]{2}$', 'xSKU-12')).toBe(false);
  });

  it('stays case-insensitive', () => {
    expect(isValidUUIDValue('[A-Z]{3}', 'abc')).toBe(true);
  });

  it('rejects values when the format is invalid, without throwing', () => {
    expect(isValidUUIDValue('[a-z', 'abc')).toBe(false);
    expect(isValidFormat('[a-z')).toBe(false);
    expect(compileFormat('[a-z')).toBeNull();
  });

  it('rejects non-string values', () => {
    expect(isValidUUIDValue(undefined, 123)).toBe(false);
  });
});

describe('toStrapiUIDRegex', () => {
  it('accepts the format and the characters Strapi allowed before', () => {
    const regex = new RegExp(toStrapiUIDRegex('^INV/[0-9]{4}$'));
    expect(regex.test('INV/1234')).toBe(true);
    expect(regex.test('legacy-value_1.0~')).toBe(true);
    expect(regex.test('not allowed/!')).toBe(false);
  });
});
