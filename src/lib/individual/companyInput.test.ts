import { describe, expect, it } from 'vitest';
import { EMPTY_COMPANY_FORM, buildCompanyInput, companySlug, hasAnyIdentifier, isCompanyDomain, isLinkedinCompanyUrl, normalizeCompanyDomain, normalizeCompanyLinkedinUrl, pdlCompanyProfile, publicCompanyLink } from './companyInput';

describe('the domain of a company', () => {
  it('reduces an address to the bare lower-case domain', () => {
    for (const raw of ['empresa.com', 'EMPRESA.com', 'https://www.Empresa.com/inicio?x=1#a', 'http://empresa.com:8080/', ' www.empresa.com. ']) {
      expect(normalizeCompanyDomain(raw)).toEqual({ value: 'empresa.com', reason: null });
    }
    expect(normalizeCompanyDomain('https://tienda.empresa.com.pe/ofertas').value).toBe('tienda.empresa.com.pe');
  });

  it('says nothing about an empty field and explains a value that is not a domain', () => {
    expect(normalizeCompanyDomain('  ')).toEqual({ value: null, reason: null });
    expect(normalizeCompanyDomain(undefined)).toEqual({ value: null, reason: null });
    for (const raw of ['empresa', 'mi empresa.com', 'persona@empresa.com', 'http://', '.com', '-a.com']) {
      const out = normalizeCompanyDomain(raw);
      expect(out.value).toBeNull();
      expect(out.reason).toMatch(/dominio|email|espacios/);
    }
  });

  it('is strict on the server side: a bare domain and nothing else', () => {
    expect(isCompanyDomain('google.com')).toBe(true);
    expect(isCompanyDomain('a.b.example.co.uk')).toBe(true);
    for (const v of ['https://google.com', 'google.com/x', 'Google.com', 'google', 'goo gle.com', 'a@b.com', 'google.com:80', '', 5, null, 'x'.repeat(260) + '.com']) expect(isCompanyDomain(v)).toBe(false);
  });
});

describe('the LinkedIn page of a company', () => {
  it('normalizes to https://www.linkedin.com/company/<slug>', () => {
    for (const raw of [
      'linkedin.com/company/Mintlify',
      'https://www.linkedin.com/company/mintlify/',
      'HTTPS://LinkedIn.com/company/mintlify/about/?trk=public',
      'http://pe.linkedin.com/company/mintlify/jobs',
      '<https://www.linkedin.com/company/mintlify>',
    ]) {
      expect(normalizeCompanyLinkedinUrl(raw)).toEqual({ value: 'https://www.linkedin.com/company/mintlify', reason: null });
    }
    expect(normalizeCompanyLinkedinUrl('linkedin.com/company/1234567').value).toBe('https://www.linkedin.com/company/1234567');
  });

  it('rejects a person, another site and a page that is not a company, with the reason', () => {
    expect(normalizeCompanyLinkedinUrl('')).toEqual({ value: null, reason: null });
    expect(normalizeCompanyLinkedinUrl('linkedin.com/in/ana-quispe').reason).toContain('persona');
    expect(normalizeCompanyLinkedinUrl('https://example.com/company/x').reason).toContain('linkedin.com');
    expect(normalizeCompanyLinkedinUrl('https://www.linkedin.com/jobs/view/1').reason).toContain('linkedin.com/company/nombre');
    expect(normalizeCompanyLinkedinUrl('https://www.linkedin.com/company/').reason).toContain('linkedin.com/company/nombre');
    expect(normalizeCompanyLinkedinUrl('https://user:pw@www.linkedin.com/company/x').reason).not.toBeNull();
    expect(normalizeCompanyLinkedinUrl('linkedin.com/company/a b').reason).toContain('espacios');
    expect(normalizeCompanyLinkedinUrl('linkedin.com/company/a$b').reason).not.toBeNull();
  });

  it('is strict on the server side and gives People Data Labs its own form', () => {
    expect(isLinkedinCompanyUrl('https://www.linkedin.com/company/google')).toBe(true);
    expect(isLinkedinCompanyUrl('linkedin.com/company/google')).toBe(true);
    expect(isLinkedinCompanyUrl('www.linkedin.com/company/google/')).toBe(true);
    for (const v of ['https://www.linkedin.com/in/ana', 'https://evil.com/company/google', 'https://www.linkedin.com/company/google/about', 'https://www.linkedin.com/company/google?x=1', ' linkedin.com/company/google', 'javascript:alert(1)', 3]) expect(isLinkedinCompanyUrl(v)).toBe(false);
    expect(pdlCompanyProfile('https://www.linkedin.com/company/google')).toBe('linkedin.com/company/google');
  });

  it('reads the slug and the public link of the copies providers answer with', () => {
    expect(companySlug('https://www.linkedin.com/company/Lushadata/')).toBe('lushadata');
    expect(companySlug('https://example.com')).toBeNull();
    expect(publicCompanyLink('linkedin.com/company/google')).toBe('https://www.linkedin.com/company/google');
    expect(publicCompanyLink('https://www.linkedin.com/in/ana')).toBeNull();
    expect(publicCompanyLink(null)).toBeNull();
  });
});

describe('the company form', () => {
  it('builds the input and reports the fields that did not pass', () => {
    const ok = buildCompanyInput({ name: '  Telefónica   del Perú ', domain: 'https://www.Telefonica.com.pe/', linkedin: 'linkedin.com/company/telefonica-del-peru', country: 'PE' });
    expect(ok.errors).toEqual({});
    expect(ok.input).toEqual({ name: 'Telefónica del Perú', domain: 'telefonica.com.pe', linkedinUrl: 'https://www.linkedin.com/company/telefonica-del-peru', country: 'PE' });

    const bad = buildCompanyInput({ ...EMPTY_COMPANY_FORM, domain: 'nope', linkedin: 'linkedin.com/in/x', country: 'ZZ' });
    expect(Object.keys(bad.errors).sort()).toEqual(['domain', 'linkedin']);
    expect(bad.input).toEqual({ name: '', domain: '', linkedinUrl: '', country: '' });
    expect(hasAnyIdentifier(bad.input)).toBe(false);
    expect(hasAnyIdentifier(ok.input)).toBe(true);
  });
});
