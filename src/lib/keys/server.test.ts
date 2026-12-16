import { describe, expect, it } from 'vitest';
import { pickKey, pickUser } from './server';

const ENV = 'env-key-from-server';

describe('pickKey', () => {
  it('uses a valid header value over the server key', () => {
    expect(pickKey('tester-key-12345', ENV)).toBe('tester-key-12345');
    expect(pickKey('a'.repeat(512), ENV)).toBe('a'.repeat(512));
    expect(pickKey('12345678', '')).toBe('12345678');
  });

  it('falls back to the server key for anything invalid', () => {
    expect(pickKey(undefined, ENV)).toBe(ENV);
    expect(pickKey(['tester-key-12345', 'other-key-12345'], ENV)).toBe(ENV);
    expect(pickKey('short', ENV)).toBe(ENV);
    expect(pickKey('a'.repeat(513), ENV)).toBe(ENV);
    expect(pickKey('has space inside', ENV)).toBe(ENV);
    expect(pickKey('tab\tinside-key', ENV)).toBe(ENV);
    expect(pickKey('line\nbreak-key-1', ENV)).toBe(ENV);
    expect(pickKey('ñandú-key-123456', ENV)).toBe(ENV);
    expect(pickKey('', ENV)).toBe(ENV);
  });

  it('can return an empty key and never throws', () => {
    expect(pickKey(undefined, '')).toBe('');
    expect(() => pickKey(null as unknown as string, undefined as unknown as string)).not.toThrow();
    expect(pickKey(null as unknown as string, undefined as unknown as string)).toBe('');
    expect(() => pickKey({} as unknown as string, ENV)).not.toThrow();
  });
});

describe('pickUser', () => {
  it('uses a valid name and otherwise the default', () => {
    expect(pickUser('ana.perez', 'scraping.test')).toBe('ana.perez');
    expect(pickUser('ana perez', 'scraping.test')).toBe('scraping.test');
    expect(pickUser(['ana'], 'scraping.test')).toBe('scraping.test');
    expect(pickUser(undefined, 'scraping.test')).toBe('scraping.test');
    expect(pickUser('x'.repeat(51), 'scraping.test')).toBe('scraping.test');
  });
});
