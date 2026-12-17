import { describe, expect, it } from 'vitest';
import { keyStatusResponse, localKeyStatus, vercelKeyStatus } from './keyStatus';

describe('key status', () => {
  it('reports nothing configured on Vercel', async () => {
    const res = keyStatusResponse(vercelKeyStatus());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      configured: false,
      providers: { theirstack: false, enrichlayer: false, crustdata: false, peopledatalabs: false, lusha: false },
      deployment: 'vercel',
    });
  });

  it('reports booleans only in dev, with the key values never included', async () => {
    const body = localKeyStatus({ theirstack: 'secret-ts-key', crustdata: 'secret-cd-key', lusha: '' });
    expect(body).toEqual({
      configured: true,
      providers: { theirstack: true, enrichlayer: false, crustdata: true, peopledatalabs: false, lusha: false },
      deployment: 'local',
    });
    expect(JSON.stringify(body)).not.toContain('secret');
  });
});
