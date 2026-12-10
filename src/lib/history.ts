import Dexie from 'dexie';

const db = new Dexie('lacikit');
db.version(1).stores({ history: 'slug,opened' });
const history = db.table<{ slug: string; opened: number }, string>('history');

export async function recent(slug?: string) {
  return db.transaction('rw', history, async () => {
    if (slug) await history.put({ slug, opened: Date.now() });
    const rows = await history.orderBy('opened').reverse().toArray();
    if (rows.length > 20) await history.bulkDelete(rows.slice(20).map(row => row.slug));
    return rows.slice(0, 20).map(row => row.slug);
  });
}
export const clearHistory = () => history.clear();
