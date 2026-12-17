// Vercel Function: relay to TheirStack, EnrichLayer and Crustdata. Reached through the rewrites of vercel.json.
// No server keys are ever passed in: the key must come from the browser header.
import { handleRewrittenRelay } from '../server/relay.js';

export default {
  fetch: (request: Request) => handleRewrittenRelay(request),
};
