import { LAYOUT, roundRect, type Stage } from "./stage";

const GOLD = "#ff9f43";
const STEEL = "#8aa0c8";
const PANEL = "#0b1322";
const PANEL_EDGE = "#1f2c46";

/** Draw the static bridge chrome: header, viewscreen bezel and panel backgrounds. */
export function drawChrome(stage: Stage, title: string): void {
  const { ctx } = stage;

  // header
  const hg = ctx.createLinearGradient(0, 0, 0, LAYOUT.header.h);
  hg.addColorStop(0, "#0e1728");
  hg.addColorStop(1, "#070d18");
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

  // viewscreen bezel (metallic, with glow)
  const v = LAYOUT.viewscreen;
  ctx.save();
  ctx.shadowColor = "rgba(80,140,230,0.3)";
  ctx.shadowBlur = 14;
  ctx.strokeStyle = STEEL;
  ctx.lineWidth = 8;
  roundRect(ctx, v.x - 6, v.y - 6, v.w + 12, v.h + 12, 16);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = "rgba(192,212,246,0.5)";
  ctx.lineWidth = 2;
  roundRect(ctx, v.x - 6, v.y - 6, v.w + 12, v.h + 12, 16);
  ctx.stroke();
  ctx.strokeStyle = "#223650";
  ctx.lineWidth = 2;
  roundRect(ctx, v.x, v.y, v.w, v.h, 10);
  ctx.stroke();
  // bezel side lights
  ctx.fillStyle = GOLD;
  roundRect(ctx, v.x - 26, v.y + 20, 14, 70, 6);
  ctx.fill();
  roundRect(ctx, v.x + v.w + 12, v.y + 20, 14, 70, 6);
  ctx.fill();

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
