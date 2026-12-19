// Catch-all Pages Function for /api/* — all routing lives in ../_lib/api.js.
import { handleApi } from '../_lib/api.js';
import { handleSiteEvents } from '../_lib/events.js';

export async function onRequest(context) {
  const path = new URL(context.request.url).pathname;
  if (path === '/api/_site/events' || path === '/api/_site/events/') {
    return handleSiteEvents(context.request, context.env);
  }
  return handleApi(context.request, context.env);
}
