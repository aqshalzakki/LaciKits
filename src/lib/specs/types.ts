// Declarative tools rendered by Spec.svelte. Keep these modules free of runtime imports so
// `.analysis/specs.test.mjs` can load them in Node (type-only imports are stripped).
export type L = [string, string]; // Indonesian, English
export type T = (id: string, en: string) => string;
export type Field = {
  id: string;
  label: L;
  /** area: large text input in the stage; file: File[] picked or dropped; the rest render as form controls. */
  kind?: 'file' | 'password' | 'text' | 'area' | 'number' | 'select' | 'seg' | 'check' | 'color' | 'date' | 'datetime' | 'time' | 'range';
  value?: string | number | boolean;
  options?: [string | number, L | string][];
  min?: number; max?: number; step?: number;
  placeholder?: string;
  /** file fields: accepted types and whether several files are allowed. */
  accept?: string; multiple?: boolean; directory?: boolean;
  /** Show only when another field has this value. */
  when?: [string, (string | number | boolean)[]];
};
export type Row = [L | string, string | number];
export type Result = string | {
  text?: string;
  rows?: Row[];
  table?: { head: string[]; rows: (string | number)[][] };
  /** Inline CSS for a preview box, or an SVG document, or HTML rendered in a sandboxed frame without scripts. */
  css?: string; svg?: string; html?: string;
  /** CSS for the area behind the preview box (e.g. a photo-like backdrop for glass effects). */
  stage?: string;
  /** Preview box text (default "Preview"). */
  label?: string;
  /** Text output language for the editor font and download name. */
  file?: string;
  note?: L;
  /** Generated files: previewed by MIME type (image, audio, video), downloaded singly or as a ZIP. */
  output?: { name: string; blob: Blob }[];
};
/** Long-running tools report progress and stop when the signal aborts. */
export type RunCtx = { progress: (fraction: number) => void; signal: AbortSignal; onPause?: (pause: (paused: boolean) => void) => void };
export type Spec = {
  fields: Field[];
  run: (v: Record<string, any>, t: T, ctx?: RunCtx) => Result | Promise<Result>;
  /** Run only on the button (heavy work such as video re-encoding), with a progress bar and Cancel. */
  manual?: boolean;
  /** Values for the "Sample" button; `expect` is checked by the self-test. */
  sample?: Record<string, any>;
  expect?: string | RegExp;
  /** Generators: run on the button instead of on every change. */
  button?: L;
  /** Re-run every N ms (clocks). */
  every?: number;
  /** Needs browser APIs (canvas, pdf.js, audio); skipped by the Node self-test. */
  browser?: boolean;
};
