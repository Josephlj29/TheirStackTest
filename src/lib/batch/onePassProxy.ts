import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { isLinkedinPersonUrl } from './normalize';
import { nonnegative, obj, str, professionalData, type SingleProvider } from './profileOnePass';
import { isCompanyDomain, isLinkedinCompanyUrl } from '../individual/companyInput';
import { reduceLushaCompany, reducePdlCompany } from '../individual/companyReduce';
import { KEY_HEADER } from '../keys/constants';
import { pickKey } from '../keys/server';

const PDL = '/peopledatalabs/v5/person/enrich',
  SEARCH = '/lusha/v3/contacts/search',
  USAGE = '/lusha/v3/account/usage',
  AUTOCOMPLETE = '/peopledatalabs/v5/autocomplete',
  PDL_COMPANY = '/peopledatalabs/v5/company/enrich',
  LUSHA_COMPANY = '/lusha/v3/companies/search-and-enrich';
/** Minimum likelihood the company route asks People Data Labs for; the client cannot change it. */
const PDL_COMPANY_MIN_LIKELIHOOD = 6;
/** The only fields the company route asks People Data Labs to return. */
const PDL_COMPANY_FIELDS = 'name,website,industry,size,employee_count,founded,location,linkedin_url,summary';
const PLACE = /^[\p{L}\p{N} .,'-]{2,100}$/u;
const bounded = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.length <= 260;
/** `linkKeys` are the fields that must hold a LinkedIn person profile link (host linkedin.com, path /in/<slug>, 200 characters at most). */
const restricted = (r: Record<string, unknown>, allowed: string[], linkKeys: string[] = []) =>
  Object.keys(r).every((k) => allowed.includes(k) && bounded(r[k]) && (!linkKeys.includes(k) || isLinkedinPersonUrl(r[k])));
/** Maps exact local routes to fixed upstream methods, hosts and allowlisted inputs. Never forwards a client URL, key, or headers. */
export function resolveCall(
  path: string,
  method: string,
  body: unknown,
): { id: SingleProvider; url: string; init: RequestInit } | null {
  const r = obj(body);
  // Free key check of People Data Labs: it takes no client input, whatever query string arrives is dropped.
  if (path.split('?')[0] === AUTOCOMPLETE && method === 'GET')
    return {
      id: 'peopledatalabs',
      url: 'https://api.peopledatalabs.com/v5/autocomplete?field=country&text=peru&size=1',
      init: { method: 'GET' },
    };
  if (path === USAGE && method === 'GET')
    return { id: 'lusha', url: 'https://api.lusha.com/v3/account/usage', init: { method: 'GET' } };
  if (method !== 'POST') return null;
  if (path === PDL) {
    const { min_likelihood, ...fields } = r;
    if (
      min_likelihood !== 8 ||
      !restricted(fields, ['email', 'phone', 'name', 'company', 'country', 'profile'], ['profile']) ||
      !(fields.email || fields.phone || fields.profile || (fields.name && fields.company))
    )
      return null;
    const params = new URLSearchParams({
      ...(fields as Record<string, string>),
      min_likelihood: '8',
      include_if_matched: 'true',
      required: 'full_name AND (job_title OR job_company_name OR linkedin_url)',
      data_include: 'full_name,job_title,job_company_name,location_country,location_name,linkedin_url',
    });
    return {
      id: 'peopledatalabs',
      url: 'https://api.peopledatalabs.com/v5/person/enrich?' + params.toString(),
      init: { method: 'GET' },
    };
  }
  if (path === PDL_COMPANY) {
    // A company is looked up by name, website, LinkedIn page or place; the likelihood and the returned fields are fixed here.
    if (
      !restricted(r, ['name', 'website', 'profile', 'location']) ||
      !(r.name || r.website || r.profile) ||
      (r.website !== undefined && !isCompanyDomain(r.website)) ||
      (r.profile !== undefined && !isLinkedinCompanyUrl(r.profile)) ||
      (r.location !== undefined && !PLACE.test(r.location as string))
    )
      return null;
    const params = new URLSearchParams({
      ...(r as Record<string, string>),
      ...(r.profile !== undefined ? { profile: (r.profile as string).replace(/^https:\/\/(www\.)?/i, '') } : {}),
      min_likelihood: String(PDL_COMPANY_MIN_LIKELIHOOD),
      data_include: PDL_COMPANY_FIELDS,
    });
    return {
      id: 'peopledatalabs',
      url: 'https://api.peopledatalabs.com/v5/company/enrich?' + params.toString(),
      init: { method: 'GET' },
    };
  }
  if (path === LUSHA_COMPANY) {
    // One company by domain or by name, and nothing else: never a `reveal`, so no premium field is requested or charged.
    const keys = Object.keys(r);
    if (keys.length !== 1 || !restricted(r, ['domain', 'name']) || (r.domain !== undefined && !isCompanyDomain(r.domain))) return null;
    return {
      id: 'lusha',
      url: 'https://api.lusha.com/v3/companies/search-and-enrich',
      init: { method: 'POST', body: JSON.stringify({ companies: [{ clientReferenceId: 'r1', [keys[0]]: r[keys[0]] }] }) },
    };
  }
  if (path !== SEARCH || Object.keys(r).length !== 1 || !Array.isArray(r.contacts) || r.contacts.length !== 1) return null;
  const contact = obj(r.contacts[0]);
  if (
    !restricted(contact, ['email', 'firstName', 'lastName', 'companyName', 'linkedinUrl'], ['linkedinUrl']) ||
    !(contact.email || contact.linkedinUrl || (contact.firstName && contact.lastName && contact.companyName))
  )
    return null;
  return {
    id: 'lusha',
    url: 'https://api.lusha.com/v3/contacts/search',
    init: { method: 'POST', body: JSON.stringify({ contacts: [contact] }) },
  };
}
const reply = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
async function bodyOf(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const b = Buffer.from(chunk);
    size += b.length;
    if (size > 4096) throw new Error();
    chunks.push(b);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function singleProviderPlugin(keys: Record<SingleProvider, string>): Plugin {
  return {
    name: 'professional-profile-batch',
    configureServer(server) {
      server.middlewares.use('/__people', async (req, res) => {
        const method = req.method ?? '',
          path = req.url ?? '';
        const host = req.headers.host ?? '';
        if (
          !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) ||
          (req.headers.origin && req.headers.origin !== 'http://' + host) ||
          req.headers['sec-fetch-site'] === 'cross-site'
        )
          return reply(res, 403, { error: 'forbidden' });
        if (method === 'POST' && req.headers['content-type']?.split(';')[0] !== 'application/json')
          return reply(res, 415, { error: 'json_required' });
        let raw: unknown;
        try {
          raw = method === 'POST' ? await bodyOf(req) : null;
        } catch {
          return reply(res, 400, { error: 'invalid_input' });
        }
        const call = resolveCall(path, method, raw);
        if (!call) return reply(res, 400, { error: 'unsupported_request' });
        const key = pickKey(req.headers[KEY_HEADER], keys[call.id]);
        if (!key) return reply(res, 401, { error: 'not_configured' });
        const abort = new AbortController(),
          timer = setTimeout(() => abort.abort(), 75000);
        try {
          const upstream = await fetch(call.url, {
            ...call.init,
            redirect: 'error',
            signal: abort.signal,
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              [call.id === 'lusha' ? 'api_key' : 'X-Api-Key']: key,
            },
          });
          if (!upstream.ok) return reply(res, upstream.status, { error: 'provider_rejected' });
          if (path.split('?')[0] === AUTOCOMPLETE) return reply(res, 200, { status: 200 });
          const data = obj(await upstream.json());
          if (path === USAGE) return reply(res, 200, { pricing: { api_search: obj(data.pricing).api_search } });
          if (path === PDL_COMPANY)
            return reply(res, 200, { status: 200, likelihood: typeof data.likelihood === 'number' ? data.likelihood : null, data: reducePdlCompany(data) });
          if (path === LUSHA_COMPANY)
            return reply(res, 200, {
              status: str(data.status),
              results: Array.isArray(data.results)
                ? data.results.slice(0, 1).map((row) => (obj(row).error ? { error: { code: str(obj(obj(row).error).code) } } : reduceLushaCompany(row)))
                : undefined,
              billing: { creditsCharged: nonnegative(obj(data.billing).creditsCharged) },
            });
          if (call.id === 'peopledatalabs')
            return reply(res, 200, {
              status: data.status,
              likelihood: data.likelihood,
              matched: data.matched,
              data: professionalData('peopledatalabs', data.data),
            });
          return reply(res, 200, {
            status: str(data.status),
            results: Array.isArray(data.results)
              ? data.results.map((row) =>
                  obj(row).error ? { error: { code: str(obj(obj(row).error).code) } } : professionalData('lusha', row),
                )
              : undefined,
            billing: { creditsCharged: obj(data.billing).creditsCharged },
          });
        } catch {
          return reply(res, 502, { error: 'provider_unavailable' });
        } finally {
          clearTimeout(timer);
        }
      });
    },
  };
}
