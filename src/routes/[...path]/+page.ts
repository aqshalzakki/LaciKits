import { tools } from '../../lib/catalog';

export const prerender = true;
export const trailingSlash = 'always';
export function entries() {
  const paths = ['', 'favorites', 'recent', ...tools.flatMap(t => ['tools/' + t.slug, 'category/' + t.category])];
  const localized = ['id', 'en'].flatMap(lang => [...new Set(paths)].map(path => ({ path: path ? lang + '/' + path : lang })));
  return [{path: ''}, ...localized];
}
