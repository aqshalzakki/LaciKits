// A photo editor project as a file the user keeps: the opened picture plus every edit. Nothing is stored in the browser.
export type ProjectLayer = { id: number; kind: string; x1: number; y1: number; x2: number; y2: number; points?: number[]; color: string; size: number; fill?: boolean; text?: string; image?: string; hidden?: boolean; angle?: number };
export type ProjectSnap = { layers: ProjectLayer[]; quarter: number; flipX: boolean; flipY: boolean; straighten: number;
  tone: { brightness: number; contrast: number; saturation: number; warmth: number; sepia: number }; pv: number; ph: number;
  rect: { x: number; y: number; width: number; height: number }; aspect: number; frame: [number, string, number]; canvas?: string };

const KINDS = ['text', 'rect', 'ellipse', 'arrow', 'line', 'brush', 'erase', 'image'];
const fail = () => { throw new Error('Not a LaciKit project') };
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : fail();
const bool = (v: unknown) => v === true;
const str = (v: unknown) => typeof v === 'string' ? v : fail();
const obj = (v: unknown) => v && typeof v === 'object' ? v as Record<string, unknown> : fail();
const list = (v: unknown, max: number) => Array.isArray(v) && v.length <= max ? v : fail();
const color = (v: unknown) => /^#[0-9a-f]{3,8}$/i.test(str(v)) ? v as string : fail();
const picture = (v: unknown) => /^data:image\/[a-z.+-]+;base64,[a-z0-9+/=]+$/i.test(str(v)) ? v as string : fail();

/** The file is outside input: every value is checked and only known keys are copied. */
export function parseProject(text: string): { name: string; picture: string; snap: ProjectSnap } {
  let raw: Record<string, unknown>;
  try { raw = obj(JSON.parse(text)) } catch { return fail() }
  if (raw.app !== 'lacikit-project' || raw.version !== 1) fail();
  const s = obj(raw.snap), tone = obj(s.tone), rect = obj(s.rect), frame = list(s.frame, 3);
  const layers = list(s.layers, 2000).map((item): ProjectLayer => {
    const l = obj(item), kind = str(l.kind);
    if (!KINDS.includes(kind) || (kind === 'image' && l.image === undefined)) fail();
    return { id: num(l.id), kind, x1: num(l.x1), y1: num(l.y1), x2: num(l.x2), y2: num(l.y2), color: color(l.color), size: num(l.size),
      ...(l.points === undefined ? {} : { points: list(l.points, 100000).map(num) }),
      ...(l.text === undefined ? {} : { text: str(l.text) }),
      ...(l.image === undefined ? {} : { image: picture(l.image) }),
      ...(l.angle === undefined ? {} : { angle: num(l.angle) }),
      fill: bool(l.fill), hidden: bool(l.hidden) };
  });
  return { name: str(raw.name).slice(0, 120), picture: picture(raw.picture), snap: {
    layers, quarter: [0, 1, 2, 3].includes(num(s.quarter)) ? s.quarter as number : fail(), flipX: bool(s.flipX), flipY: bool(s.flipY), straighten: num(s.straighten),
    tone: { brightness: num(tone.brightness), contrast: num(tone.contrast), saturation: num(tone.saturation), warmth: num(tone.warmth), sepia: num(tone.sepia) },
    pv: num(s.pv), ph: num(s.ph), rect: { x: num(rect.x), y: num(rect.y), width: num(rect.width), height: num(rect.height) }, aspect: num(s.aspect),
    frame: [num(frame[0]), color(frame[1]), num(frame[2])], ...(s.canvas === undefined ? {} : { canvas: color(s.canvas) }) } };
}
export const projectText = (name: string, picture: string, snap: ProjectSnap) => JSON.stringify({ app: 'lacikit-project', version: 1, name, picture, snap });
/** atob rather than fetch: the production CSP does not allow fetching data: URLs. */
export function fromDataUrl(url: string, name: string) {
  const [head, body] = url.split(','), bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0));
  return new File([bytes], name, { type: head.slice(5).split(';')[0] });
}
export const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});
