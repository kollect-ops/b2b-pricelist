// A small PDF writer: text, filled rectangles and lines on Letter pages, with the two built-in
// Helvetica fonts (nothing embedded). It is a few string joins, so it stays far below the Worker's
// CPU limit even for the full catalog, where a general PDF library took hundreds of milliseconds.
// Pure (no I/O), tested in test/units.test.ts.

export type Font = 'regular' | 'bold';
export type Rgb = [number, number, number];

// Helvetica and Helvetica-Bold advance widths (1/1000 em) for WinAnsi codes 32..255; -1 = unused.
// From the standard Adobe font metrics (as shipped in @pdf-lib/standard-fonts).
const W_REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

const SUBSTITUTES: Record<string, string> = {
  '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"', '„': '"', '–': '-', '—': '-',
  '…': '...', '•': '*', '™': '(TM)', '€': 'EUR', ' ': ' ', '　': ' ', '（': '(', '）': ')',
};

/**
 * Text the built-in fonts can draw: Latin-1. Smart quotes and dashes become ASCII, accented letters
 * outside Latin-1 lose their accent, and anything else (e.g. Japanese) becomes "?".
 */
export function toLatin1(s: string): string {
  let out = '';
  for (const ch of String(s ?? '').normalize('NFC')) {
    const code = ch.codePointAt(0)!;
    if (code < 32 || code === 127) out += ' ';
    else if (code < 127 || (code >= 160 && code <= 255)) out += ch;
    else if (SUBSTITUTES[ch]) out += SUBSTITUTES[ch];
    else {
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += base.length === 1 && base.charCodeAt(0) < 256 && base.charCodeAt(0) >= 32 ? base : '?';
    }
  }
  return out;
}

/** Width in points of Latin-1 text. */
export function textWidth(s: string, size: number, font: Font = 'regular'): number {
  const table = font === 'bold' ? W_BOLD : W_REGULAR;
  let w = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const v = c >= 32 && c <= 255 ? table[c - 32]! : -1;
    w += v > 0 ? v : 556;
  }
  return (w * size) / 1000;
}

/** Cuts text to fit maxWidth, ending in "..." when cut. */
export function fitText(s: string, maxWidth: number, size: number, font: Font = 'regular'): string {
  if (textWidth(s, size, font) <= maxWidth) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(`${s.slice(0, mid).trimEnd()}...`, size, font) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${s.slice(0, lo).trimEnd()}...`;
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const pdfString = (s: string) => `(${s.replace(/[\\()]/g, (c) => `\\${c}`)})`;
const color = (c: Rgb, op: 'rg' | 'RG') => `${n(c[0])} ${n(c[1])} ${n(c[2])} ${op}`;

export class PdfDocument {
  readonly width = 612;
  readonly height = 792;
  private pages: string[][] = [];

  constructor(private title: string) {}

  get pageCount() { return this.pages.length; }

  addPage(): number {
    this.pages.push([]);
    return this.pages.length - 1;
  }

  private ops(page: number) {
    const ops = this.pages[page];
    if (!ops) throw new Error(`No page ${page}`);
    return ops;
  }

  /** Draws text with its baseline at y. The text is converted with toLatin1 and cut to maxWidth. */
  text(page: number, x: number, y: number, raw: string, o: { size?: number; font?: Font; color?: Rgb; align?: 'left' | 'right'; maxWidth?: number } = {}) {
    const size = o.size ?? 10, font = o.font ?? 'regular';
    let s = toLatin1(raw);
    if (o.maxWidth) s = fitText(s, o.maxWidth, size, font);
    if (!s) return;
    const left = o.align === 'right' ? x - textWidth(s, size, font) : x;
    this.ops(page).push(`BT ${color(o.color ?? [0, 0, 0], 'rg')} /${font === 'bold' ? 'F2' : 'F1'} ${n(size)} Tf 1 0 0 1 ${n(left)} ${n(y)} Tm ${pdfString(s)} Tj ET`);
  }

  rect(page: number, x: number, y: number, w: number, h: number, fill: Rgb) {
    this.ops(page).push(`${color(fill, 'rg')} ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f`);
  }

  line(page: number, x1: number, y1: number, x2: number, y2: number, stroke: Rgb, width = 0.5) {
    this.ops(page).push(`${color(stroke, 'RG')} ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`);
  }

  /** The finished file. Every character is below 256, so one character is one byte. */
  toBytes(): Uint8Array {
    if (!this.pages.length) this.addPage();
    const objects: string[] = [];
    const add = (body: string) => objects.push(body);
    // 1 catalog, 2 page tree, 3-4 fonts, 5 info, then a page and its content per page.
    const pageIds = this.pages.map((_, i) => 6 + i * 2);
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${this.pages.length} >>`);
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    add(`<< /Title ${pdfString(toLatin1(this.title))} /Producer (Kollect price list) >>`);
    this.pages.forEach((ops, i) => {
      const content = ops.join('\n');
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageIds[i]! + 1} 0 R >>`);
      add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });
    let out = '%PDF-1.4\n%âãÏÓ\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${o.toString().padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i);
    return bytes;
  }
}
