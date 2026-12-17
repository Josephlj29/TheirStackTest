// Vercel Function: relay to People Data Labs and Lusha (`/__people/*`). No server keys are ever passed in.
import { handleRewrittenPeople } from '../server/people.js';

export default {
  fetch: (request: Request) => handleRewrittenPeople(request),
};
