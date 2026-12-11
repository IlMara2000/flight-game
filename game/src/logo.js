// The CIRRUS mark: a survey ring with a small aircraft cutting through it. One geometry, drawn on
// the canvas for the title screen and copied in favicon.svg for the tab. The ring leans and the
// aircraft banks toward a finger on a phone or the pointer on a desk.

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/**
 * Draw the mark, centred on cx/cy, in a square of `size` pixels.
 * `look` is -1 to 1 on both axes: the aircraft banks on x and slides down on y.
 */
export function drawMark(ctx, cx, cy, size, options = {}) {
  const look = options.look ?? { x: 0, y: 0 };
  const s = size / 64;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineCap = 'round';

  // The gate: a ring with a gap at the lower right, so it reads as a course marker, not a coin.
  const start = 1.15 + look.x * 0.35;
  ctx.lineWidth = 3.8;
  ctx.strokeStyle = options.ring ?? '#7ce8ff';
  ctx.shadowColor = options.ring ?? '#7ce8ff';
  ctx.shadowBlur = 9;
  ctx.beginPath();
  ctx.arc(0, 0, 22, start, start + Math.PI * 1.66);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // The aircraft: a jet from above, drawn in strokes so it never reads as a play button.
  ctx.save();
  ctx.rotate(look.x * 0.24);
  ctx.translate(0, look.y * 2.6);
  ctx.strokeStyle = options.plane ?? '#eaf4ea';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-13, 0);
  ctx.moveTo(4, 0);
  ctx.lineTo(-9, -9.5);
  ctx.moveTo(4, 0);
  ctx.lineTo(-9, 9.5);
  ctx.moveTo(-9.5, 0);
  ctx.lineTo(-14, -4.5);
  ctx.moveTo(-9.5, 0);
  ctx.lineTo(-14, 4.5);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/** The header lockup: the mark and the name, centred on cx. `size` is the type size. */
export function drawLockup(ctx, cx, cy, size, options = {}) {
  const word = 'CIRRUS';
  const look = options.look ?? { x: 0, y: 0 };
  ctx.save();
  ctx.font = `700 ${size}px ${MONO}`;
  ctx.letterSpacing = `${Math.max(0, size * 0.07)}px`;
  const wordWidth = ctx.measureText(word).width;
  const markSize = size * 1.08;
  const gap = size * 0.24;
  const total = markSize + gap + wordWidth;
  const left = Math.max(12, cx - total / 2);

  drawMark(ctx, left + markSize / 2, cy, markSize, options);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = options.colour ?? '#eaf4ea';
  if (options.glow) {
    ctx.shadowColor = options.glowColour ?? 'rgba(157, 255, 196, 0.5)';
    ctx.shadowBlur = options.glow;
  }
  ctx.fillText(word, left + markSize + gap, cy + size * 0.04);
  ctx.restore();
  return total;
}
