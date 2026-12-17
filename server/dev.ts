// Vite dev middleware: calls the same shared handlers as the Vercel functions, so `npm run dev` behaves like production.
// The only difference is that server-side keys from the local environment are passed in as a fallback.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { handlePeople } from './people.js';
import { keyStatusResponse, localKeyStatus } from './keyStatus.js';
import { handleRelay, RELAY_MAX_BODY, type RelayProvider } from './relay.js';

export interface DevKeys {
  theirstack: string;
  enrichlayer: string;
  crustdata: string;
  peopledatalabs: string;
  lusha: string;
}

/** Turns a Node request into a Web Request. The body is kept only up to a little over the largest cap; the handlers reject it. */
async function toRequest(req: IncomingMessage, pathAndQuery: string): Promise<Request> {
  const method = req.method ?? 'GET';
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  let body: Buffer | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    const chunks: Buffer[] = [];
    let kept = 0;
    // Keep draining (so the client gets its answer) but stop storing past the cap.
    for await (const chunk of req) {
      const b = Buffer.from(chunk);
      if (kept <= RELAY_MAX_BODY) {
        chunks.push(b);
        kept += b.length;
      }
    }
    if (kept > 0) body = Buffer.concat(chunks);
  }
  return new Request(`http://${req.headers.host ?? 'localhost'}${pathAndQuery}`, { method, headers, body });
}

async function send(res: ServerResponse, response: Response) {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}

export function providerRelayPlugin(keys: DevKeys): Plugin {
  return {
    name: 'provider-relay',
    configureServer(server) {
      for (const provider of ['theirstack', 'enrichlayer', 'crustdata'] as RelayProvider[]) {
        server.middlewares.use(`/api-${provider}`, async (req, res) => {
          // Connect strips the mount prefix, so `req.url` is the provider path plus its query string.
          const url = req.url ?? '/';
          const cut = url.indexOf('?');
          const path = cut < 0 ? url : url.slice(0, cut);
          const search = cut < 0 ? '' : url.slice(cut);
          await send(res, await handleRelay(await toRequest(req, req.originalUrl ?? url), provider, path, search, { envKeys: keys }));
        });
      }
      server.middlewares.use('/__people', async (req, res) => {
        const url = req.url ?? '/';
        await send(res, await handlePeople(await toRequest(req, req.originalUrl ?? url), url, { envKeys: keys, localOnly: true }));
      });
      server.middlewares.use('/__key-status', async (_req, res) => {
        await send(res, keyStatusResponse(localKeyStatus(keys)));
      });
    },
  };
}
