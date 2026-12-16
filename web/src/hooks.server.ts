import type { Handle } from '@sveltejs/kit/hooks';

// The public documents set their own title and description; drop the defaults app.html carries for the landing page and the app
const own = new Set(['/terms', '/privacy', '/faq']);
const defaults = /<(?:title|meta)\b[^>]*\bdata-default\b[^>]*>(?:[^<]*<\/title>)?/g;

export const handle: Handle = ({ event, resolve }) =>
  own.has(event.route.id ?? '')
    ? resolve(event, { transformPageChunk: ({ html }) => html.replace(defaults, '') })
    : resolve(event);
