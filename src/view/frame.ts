import { LAYOUT, roundRect, type Stage } from "./stage";

const GOLD = "#ff9f43";
const PANEL = "#0b1322";
const PANEL_EDGE = "#1f2c46";

/** Draw the static bridge chrome: header, viewscreen bezel and panel backgrounds. */
export function drawChrome(stage: Stage, title: string): void {
  const { ctx } = stage;

  // header (translucent so the cockpit ceiling shows through)
  const hg = ctx.createLinearGradient(0, 0, 0, LAYOUT.header.h);
  hg.addColorStop(0, "rgba(10,17,30,0.82)");
  hg.addColorStop(1, "rgba(7,13,24,0.62)");
  ctx.fillStyle = hg;
  ctx.fillRect(LAYOUT.header.x, LAYOUT.header.y, LAYOUT.header.w, LAYOUT.header.h);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 0, 10, LAYOUT.header.h);
  stage.text(24, 24, title, GOLD, "700 16px ui-monospace, monospace");
  ctx.save();
  ctx.shadowColor = "rgba(90,160,255,0.4)";
  ctx.shadowBlur = 6;
  ctx.strokeStyle = "#2a3c5e";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, LAYOUT.header.h - 1);
  ctx.lineTo(LAYOUT.header.w, LAYOUT.header.h - 1);
  ctx.stroke();
  ctx.restore();

  // (viewscreen bezel is supplied by the photoreal cockpit image)

  // panels
  panel(stage, LAYOUT.srs, "SHORT-RANGE SENSORS");
  panel(stage, LAYOUT.message, "BRIDGE");
}

function panel(stage: Stage, r: { x: number; y: number; w: number; h: number }, label: string): void {
  const { ctx } = stage;
  ctx.fillStyle = PANEL;
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.stroke();
  // title tab
  ctx.fillStyle = "#b07bd0";
  roundRect(ctx, r.x + 10, r.y + 8, 10 + label.length * 7.5, 18, 8);
  ctx.fill();
  stage.text(r.x + 16, r.y + 21, label, "#180f22", "700 11px ui-monospace, monospace");
}
