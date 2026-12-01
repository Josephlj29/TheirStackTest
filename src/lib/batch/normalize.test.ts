import { describe, expect, it } from 'vitest';
import { countryFromInput, maskEmail, maskPhone, nameTokens, normalizeEmail, normalizePhone, normalizeText, titleCase } from './normalize';

describe('normalizeText / nameTokens', () => {
  it('lowercases, strips accents and collapses punctuation', () => {
    expect(normalizeText('  María-José  Núñez ')).toBe('maria jose nunez');
  });

  it('drops name particles from the matching tokens', () => {
    expect(nameTokens('Juan Carlos de la Cruz')).toEqual(['juan', 'carlos', 'cruz']);
  });
});

describe('titleCase', () => {
  it('capitalizes each word and lowercases the rest', () => {
    expect(titleCase('juan CARLOS pérez')).toBe('Juan Carlos Pérez');
  });

  it('keeps particles in lower case except at the start', () => {
    expect(titleCase('maría de los ángeles')).toBe('María de los Ángeles');
    expect(titleCase('DE LA CRUZ')).toBe('De la Cruz');
  });
});

describe('countryFromInput', () => {
  it.each([
    ['PE', 'PE'],
    ['pe', 'PE'],
    ['Perú', 'PE'],
    ['peru', 'PE'],
    ['51', 'PE'],
    ['+51', 'PE'],
    ['Colombia', 'CO'],
    ['57', 'CO'],
    ['México', 'MX'],
    ['mexico', 'MX'],
    ['52', 'MX'],
    ['mx', 'MX'],
  ])('%s -> %s', (input, expected) => {
    expect(countryFromInput(input)).toBe(expected);
  });

  it('returns null for unknown or empty values', () => {
    expect(countryFromInput('Atlantis')).toBeNull();
    expect(countryFromInput('')).toBeNull();
    expect(countryFromInput(undefined)).toBeNull();
  });
});

describe('normalizePhone', () => {
  it('builds E.164 for a Peruvian mobile', () => {
    expect(normalizePhone('987 654 321', 'PE').value).toBe('+51987654321');
  });

  it('keeps an existing + and strips separators', () => {
    expect(normalizePhone('+51 987-654-321', null).value).toBe('+51987654321');
  });

  it('handles Colombian and Mexican numbers with parentheses and spaces', () => {
    expect(normalizePhone('(300) 123-4567', 'CO').value).toBe('+573001234567');
    expect(normalizePhone('55 1234 5678', 'MX').value).toBe('+525512345678');
  });

  it('strips leading zeros and the international 00 prefix', () => {
    expect(normalizePhone('0987654321', 'PE').value).toBe('+51987654321');
    expect(normalizePhone('0051987654321', 'PE').value).toBe('+51987654321');
    expect(normalizePhone('03001234567', 'CO').value).toBe('+573001234567');
  });

  it('accepts the number already carrying the country code', () => {
    expect(normalizePhone('51987654321', 'PE').value).toBe('+51987654321');
    expect(normalizePhone('573001234567', 'CO').value).toBe('+573001234567');
  });

  it('drops the legacy 1 after +52 of Mexican mobiles', () => {
    expect(normalizePhone('+521 55 1234 5678', 'MX').value).toBe('+525512345678');
  });

  it('keeps a foreign number that already has a plus sign', () => {
    expect(normalizePhone('+44 20 7946 0958', 'PE').value).toBe('+442079460958');
  });

  it('rejects numbers that do not fit the country, with a reason', () => {
    const short = normalizePhone('12345', 'PE');
    expect(short.value).toBeNull();
    expect(short.reason).toBeTruthy();
    expect(normalizePhone('887654321', 'PE').value).toBeNull(); // Peruvian mobiles start with 9
    expect(normalizePhone('2001234567', 'CO').value).toBeNull(); // Colombian mobiles start with 3
  });

  it('cannot build a number without a country when there is no plus sign', () => {
    const r = normalizePhone('987654321', null);
    expect(r.value).toBeNull();
    expect(r.reason).toMatch(/país/i);
  });

  it('treats an empty value as missing, not as invalid', () => {
    expect(normalizePhone('  ', 'PE')).toEqual({ value: null, reason: null });
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail(' Juan.Perez@Dominio.COM ').value).toBe('juan.perez@dominio.com');
  });

  it('rejects malformed addresses with a reason', () => {
    expect(normalizeEmail('sin-arroba').value).toBeNull();
    expect(normalizeEmail('sin-arroba').reason).toBeTruthy();
    expect(normalizeEmail('a@b').value).toBeNull();
    expect(normalizeEmail('a..b@c.com').value).toBeNull();
    expect(normalizeEmail('a b@c.com').value).toBeNull();
  });

  it('treats an empty value as missing', () => {
    expect(normalizeEmail('')).toEqual({ value: null, reason: null });
  });
});

describe('masking', () => {
  it('masks a Peruvian mobile keeping the first and last two digits', () => {
    expect(maskPhone('+51987654321')).toBe('+51 9•• ••• •21');
  });

  it('masks ten-digit numbers in groups of 3, 3 and 4', () => {
    expect(maskPhone('+573001234567')).toBe('+57 3•• ••• ••67');
    expect(maskPhone('+525512345678')).toBe('+52 5•• ••• ••78');
  });

  it('never leaks the middle digits of an unknown number', () => {
    const masked = maskPhone('+442079460958');
    expect(masked).not.toContain('7946');
    expect(masked.endsWith('58')).toBe(true);
  });

  it('masks the local part of an email', () => {
    expect(maskEmail('juan.perez@dominio.com')).toBe('j•••@dominio.com');
    expect(maskEmail('no-es-email')).toBe('•••');
  });

  it('returns an empty string for missing values', () => {
    expect(maskPhone(null)).toBe('');
    expect(maskEmail(null)).toBe('');
  });
});
