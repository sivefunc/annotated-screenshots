/**
 * The drawing, as HTML: the whole screen in a macOS-style window, dimmed except
 * for what is shown up close, and the close-up with numbered markers in its
 * gutter and a legend.
 *
 * `sheet.ts` puts them together into a PNG; use them directly to lay out your
 * own pages (a manual, a PDF). Styles: `STYLES`. Every class starts with `as-`
 * and every color is a CSS variable, so they can live inside another page.
 */
import { type Box, type Figure, numberInReadingOrder, placeMarkers } from './layout.js';

/** Width of the gutter where markers live, and each marker's radius, in px. */
export const GUTTER = 30;
export const MARKER_RADIUS = 10;

const fixed = (n: number): string => n.toFixed(2);

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type Rect = { x: number; y: number; width: number; height: number };

/**
 * The veil that dims the screen except for the close-up area, with some air.
 *
 * Clamped on BOTH ends: if the screen's edge eats the air on one side, the width
 * shrinks with it instead of the rectangle shifting.
 */
export function veil(
  screen: { width: number; height: number },
  area: Rect,
  air = 10,
): { path: string; rect: Rect } {
  const x = Math.max(0, area.x - air);
  const y = Math.max(0, area.y - air);
  const width = Math.min(screen.width, area.x + area.width + air) - x;
  const height = Math.min(screen.height, area.y + area.height + air) - y;
  return {
    path: `M0 0H${screen.width}V${screen.height}H0Z M${x} ${y}H${x + width}V${y + height}H${x}Z`,
    rect: { x, y, width, height },
  };
}

const LOCK =
  '<svg class="as-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

export type WindowOptions = {
  screen: { width: number; height: number };
  /** Where the close-up sits on the screen. */
  area: Rect;
  /** What the address bar reads. */
  domain: string;
  path: string;
  /** Drawn width of the window, in px. */
  width: number;
  /** The whole-screen image. */
  image: string;
  /** The tag on the highlighted area, e.g. "Close-up →". */
  tag: string;
};

export function windowHtml(o: WindowOptions): string {
  const { width: W, height: H } = o.screen;
  const v = veil(o.screen, o.area);
  const r = v.rect;
  return `<figure class="as-window" style="width:${o.width}px">
  <div class="as-bar"><span class="as-light as-red"></span><span class="as-light as-yellow"></span><span class="as-light as-green"></span><span class="as-url">${LOCK}${escapeHtml(o.domain)}${escapeHtml(o.path)}</span></div>
  <div class="as-screen">
    <img src="${escapeHtml(o.image)}" alt="">
    <svg class="as-veil" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${v.path}" fill="rgba(15,23,42,.42)" fill-rule="evenodd"/><rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="12" fill="none" style="stroke:var(--as-accent,#dc2626)" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>
    <span class="as-tag" style="left:${fixed(((r.x + r.width) / W) * 100)}%;top:${fixed((r.y / H) * 100)}%">${escapeHtml(o.tag)}</span>
  </div>
</figure>`;
}

export type CloseUpOptions = {
  crop: { width: number; height: number };
  callouts: { box: Box; text: string }[];
  /** Width the crop is drawn at, in px. The markers live in a gutter outside it. */
  drawnWidth: number;
  /** The cropped image. */
  image: string;
  /** How each legend text is written. Defaults to escaped as-is; pass your own for markdown. */
  formatText?: (text: string) => string;
};

/**
 * The close-up: the crop with numbered markers in its gutter, and its legend,
 * returned apart so the caller can put them side by side or stacked.
 */
export function closeUpHtml(o: CloseUpOptions): { canvas: string; legend: string } {
  const figure: Figure = {
    cropWidth: o.crop.width,
    cropHeight: o.crop.height,
    drawnWidth: o.drawnWidth,
    gutter: GUTTER,
    markerRadius: MARKER_RADIUS,
    gapToBox: 4,
  };
  const format = o.formatText ?? escapeHtml;
  const targets = numberInReadingOrder(o.callouts.map((c) => c.box));
  const placement = placeMarkers(targets, figure);
  const textOf = new Map<Box, string>(o.callouts.map((c) => [c.box, c.text]));
  const height = (o.crop.height / o.crop.width) * o.drawnWidth;
  const center = {
    left: -(GUTTER / o.drawnWidth) * 100,
    right: 100 + (GUTTER / o.drawnWidth) * 100,
  };
  const lines = placement.markers
    .map(
      (m) =>
        `<line x1="${fixed(m.fromX)}" y1="${fixed(m.markerY)}" x2="${fixed(m.toX)}" y2="${fixed(m.toY)}" style="stroke:var(--as-accent,#dc2626)" stroke-width="1.6" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`,
    )
    .join('');
  const markers = placement.markers
    .map(
      (m) =>
        `<span class="as-marker" style="left:${fixed(center[m.side])}%;top:${fixed(m.markerY)}%">${m.number}</span>`,
    )
    .join('');
  const padding =
    placement.bottomPadding > 0
      ? `;margin-bottom:${fixed((placement.bottomPadding / 100) * height + 12)}px`
      : '';
  const legend = targets
    .map(
      (t) =>
        `<li><span class="as-number">${t.number}</span><span>${format(textOf.get(t.box) ?? '')}</span></li>`,
    )
    .join('');
  return {
    canvas: `<div class="as-canvas" style="width:${o.drawnWidth}px;height:${fixed(height)}px${padding}"><img src="${escapeHtml(o.image)}" alt=""><svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${markers}</div>`,
    legend: `<ol class="as-legend">${legend}</ol>`,
  };
}

/** The styles for `windowHtml` and `closeUpHtml`. Set `--as-accent`, `--as-text` or `--as-line` to restyle. */
export const STYLES = `
.as-window{margin:0;flex:none;border-radius:11px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px #c3cad4,0 3px 0 1px #e5e9ef;break-inside:avoid}
.as-bar{height:28px;background:linear-gradient(#f7f7f7,#e8e8e8);border-bottom:1px solid #d6d6d6;display:flex;align-items:center;gap:7px;padding:0 11px;position:relative}
.as-light{width:11px;height:11px;border-radius:50%} .as-red{background:#ff5f57} .as-yellow{background:#febc2e} .as-green{background:#28c840}
.as-url{position:absolute;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:5px;background:#fff;border:1px solid #ddd;border-radius:6px;padding:2px 14px;font-size:10.5px;line-height:1.4;color:#475569;min-width:46%;justify-content:center;white-space:nowrap}
.as-lock{width:10px;height:10px;flex:none}
.as-screen{position:relative;line-height:0}
.as-screen img{width:100%;display:block}
.as-veil{position:absolute;inset:0;width:100%;height:100%}
.as-tag{position:absolute;transform:translate(-100%,-115%);background:var(--as-accent,#dc2626);color:#fff;font-size:10px;font-weight:700;line-height:1;padding:4px 7px;border-radius:6px;white-space:nowrap}
.as-canvas{position:relative;margin:0 auto 12px;line-height:0}
.as-canvas img{width:100%;height:100%;border-radius:8px;box-shadow:0 0 0 1px var(--as-line,#cbd5e1)}
.as-canvas svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.as-marker,.as-number{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--as-accent,#dc2626);color:#fff;font-size:11px;font-weight:700;line-height:1;flex:none}
.as-marker{position:absolute;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #fff}
.as-legend{list-style:none;margin:0;padding:0 4px;display:grid;gap:8px}
.as-legend li{display:flex;gap:9px;font-size:12.5px;line-height:1.4;color:var(--as-text,#334155);margin:0}
`;
