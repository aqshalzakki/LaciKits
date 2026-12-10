import type { Handle } from '@sveltejs/kit/hooks';

export const handle: Handle = ({event,resolve}) => {
  const language = event.url.pathname.split('/')[1];
  if (language !== 'en') return resolve(event);
  return resolve(event, {
    transformPageChunk: ({html}) => html.replace('<html lang="id">','<html lang="en">')
  });
};
