// Vercel Function: `/__key-status`. The deployed build holds no provider keys, so everything is reported as not configured.
import { keyStatusResponse, vercelKeyStatus } from '../server/keyStatus.js';

export default {
  fetch: () => keyStatusResponse(vercelKeyStatus()),
};
