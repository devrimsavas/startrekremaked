import type { Game } from "../game";
import { DESIGN, LAYOUT, roundRect, type Stage } from "../view/stage";
import { Starfield } from "../view/starfield";
import { drawContain, type GameImages } from "../assets/images";

/** A glowing Federation emblem: ringed star-field disc with a laurel and "UFP". */
function drawEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  const TAU = Math.PI * 2;
  ctx.save();
  // soft glow disc
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
  g.addColorStop(0, "rgba(90,160,230,0.28)");
  g.addColorStop(1, "rgba(90,160,230,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  // ring
  ctx.shadowColor = "rgba(130,200,255,0.7)";
  ctx.shadowBlur = 16;
  ctx.strokeStyle = "rgba(150,210,255,0.85)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // laurel arcs
  ctx.strokeStyle = "rgba(150,210,255,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, Math.PI * 0.58, Math.PI * 1.42);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.stroke();
  // star field dots
  ctx.fillStyle = "rgba(200,230,255,0.9)";
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + i;
    const rr = (((i * 73) % 100) / 100) * (r - 12);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, i % 4 === 0 ? 2.2 : 1.2, 0, TAU);
    ctx.fill();
  }
  // central 4-point star
  ctx.strokeStyle = "rgba(210,235,255,0.95)";
  ctx.lineWidth = 2;
  for (const k of [0, 1, 2, 3]) {
    const a = (k / 4) * TAU;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r * 0.4), cy + Math.sin(a) * (r * 0.4));
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "rgba(150,210,255,0.85)";
  ctx.font = "700 14px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText("UFP", cx, cy + r + 24);
  ctx.textAlign = "left";
}

const GREEN = "#7fe08a";
const WHITE = "#e8eeff";
const CYAN = "#8fd0ff";

export type IntroResult = "opened" | "ignored";

type Line = { text: string; color: string };
type Typing = { full: string; shown: number } | null;

/** Caption panel geometry — a wide band along the bottom, clear of the admiral. */
const CAP = { x: 80, y: 496, w: DESIGN.w - 160, h: 188 };

/** Full-screen "incoming transmission" backdrop: deep gradient, UFP watermark, drifting stars. */
function drawBackdrop(stage: Stage, star: Starfield): void {
  const { ctx } = stage;
  const g = ctx.createLinearGradient(0, 0, 0, DESIGN.h);
  g.addColorStop(0, "#060d1c");
  g.addColorStop(0.55, "#04080f");
  g.addColorStop(1, "#01030a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
  // faint drifting stars across the whole screen
  star.draw(ctx, { x: 0, y: LAYOUT.header.h, w: DESIGN.w, h: CAP.y - LAYOUT.header.h }, 0.04);
  // large emblem watermark behind the subject
  ctx.save();
  ctx.globalAlpha = 0.5;
  drawEmblem(ctx, DESIGN.w / 2, 270, 150);
  ctx.restore();
}

function drawHeaderBar(stage: Stage): void {
  const { ctx } = stage;
  const h = LAYOUT.header;
  const g = ctx.createLinearGradient(0, 0, 0, h.h);
  g.addColorStop(0, "#0b1424");
  g.addColorStop(1, "#060c17");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, h.w, h.h);
  ctx.fillStyle = "#ff9f43";
  ctx.fillRect(0, 0, 10, h.h);
  stage.text(24, 24, "STAR TREK  ·  THE ROMULAN ENCROACHMENT", "#ff9f43", "700 16px ui-monospace, monospace");
  stage.text(24, 46, "SUB-SPACE TRANSMISSION  //  PRIORITY-ONE CHANNEL", "#6f80a6", "12px ui-monospace, monospace");
  // live "REC" telemetry on the right
  const t = performance.now() / 1000;
  if (Math.floor(t * 1.5) % 2 === 0) {
    ctx.fillStyle = "#ff5a5a";
    ctx.beginPath();
    ctx.arc(DESIGN.w - 120, 24, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  stage.text(DESIGN.w - 108, 28, "REC", "#ff8a8a", "700 13px ui-monospace, monospace");
  stage.text(DESIGN.w - 24, 28, "LINK ●", "#6fd38a", "700 12px ui-monospace, monospace", "right");
  ctx.strokeStyle = "#2a3c5e";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, h.h - 1);
  ctx.lineTo(h.w, h.h - 1);
  ctx.stroke();
}

/** A terminal-style caption panel that types the message out, never overflowing. */
function drawTransmission(stage: Stage, lines: Line[], typing: Typing, repeatHint: boolean): void {
  const { ctx } = stage;
  // panel body
  ctx.fillStyle = "rgba(5,13,24,0.92)";
  roundRect(ctx, CAP.x, CAP.y, CAP.w, CAP.h, 12);
  ctx.fill();
  ctx.strokeStyle = "#2f6fb0";
  ctx.lineWidth = 1.5;
  roundRect(ctx, CAP.x, CAP.y, CAP.w, CAP.h, 12);
  ctx.stroke();
  // subtle terminal scanlines inside the panel
  ctx.save();
  roundRect(ctx, CAP.x, CAP.y, CAP.w, CAP.h, 12);
  ctx.clip();
  ctx.fillStyle = "rgba(90,200,255,0.03)";
  for (let yy = CAP.y + 4; yy < CAP.y + CAP.h; yy += 4) ctx.fillRect(CAP.x, yy, CAP.w, 1);
  ctx.restore();

  const x = CAP.x + 26;
  let y = CAP.y + 34;
  for (const l of lines) {
    stage.text(x, y, l.text, l.color, "700 15px ui-monospace, monospace");
    y += 26;
  }
  if (typing) {
    const shown = typing.full.slice(0, Math.floor(typing.shown));
    const wrapped = wrap(shown, 104);
    wrapped.forEach((line, i) => {
      stage.text(x + 14, y, line, "#dbe6ff", "15px ui-monospace, monospace");
      // blinking block cursor at the end of the last visible line
      if (i === wrapped.length - 1) {
        const done = typing.shown >= typing.full.length;
        const blink = Math.floor(performance.now() / 350) % 2 === 0;
        if (!done || blink) {
          const w = ctx.measureText(line).width;
          ctx.fillStyle = "#7fe08a";
          ctx.fillRect(x + 14 + w + 3, y - 12, 9, 15);
        }
      }
      y += 22;
    });
    // left margin "prompt" ticks
    ctx.fillStyle = "#2f6fb0";
    stage.text(x - 2, CAP.y + 60, ">", "#2f6fb0", "700 15px ui-monospace, monospace");
  }
  if (repeatHint) {
    stage.text(CAP.x + CAP.w - 22, CAP.y + CAP.h - 14, "PRESS  1  TO CONTINUE", "#ff9f43", "600 12px ui-monospace, monospace", "right");
  }
}

/** The cinematic opening: Data announces a priority message, then Admiral Hamilton's briefing. */
export async function runIntro(stage: Stage, star: Starfield, game: Game, images: GameImages): Promise<IntroResult> {
  let admiralShown = false;
  let lines: Line[] = [];
  let typing: Typing = null;

  const drawAdmiralScene = (): void => {
    // the admiral's own transmission backdrop (UFP corridor) with him shown fully in front
    const ctx = stage.ctx;
    const cx = DESIGN.w / 2;
    const regionTop = LAYOUT.header.h;
    const regionH = CAP.y - regionTop;
    ctx.fillStyle = "#05070e";
    ctx.fillRect(0, regionTop, DESIGN.w, regionH);
    const bw = DESIGN.w;
    const bh = bw * (images.admiralBg.height / images.admiralBg.width);
    const by = regionTop + (regionH - bh) / 2;
    ctx.drawImage(images.admiralBg, 0, by, bw, bh);
    // vignette so the admiral reads against the room
    const v = ctx.createLinearGradient(0, by, 0, by + bh);
    v.addColorStop(0, "rgba(2,5,12,0.12)");
    v.addColorStop(1, "rgba(2,5,12,0.5)");
    ctx.fillStyle = v;
    ctx.fillRect(0, by, bw, bh);
    drawContain(ctx, images.admiral, cx, regionTop + regionH / 2 + 8, 360, regionH - 6);
  };

  const render = (): void => {
    drawBackdrop(stage, star);
    if (admiralShown) drawAdmiralScene();
    drawHeaderBar(stage);
    drawTransmission(stage, lines, typing, admiralShown);
  };

  stage.onFrame((dt) => {
    star.update(dt, 0.04);
    render();
  });

  // 1) Data
  lines = [
    { text: "LT.CMDR. DATA:", color: GREEN },
    { text: "Incoming priority-one sub-space message", color: WHITE },
    { text: "from Starfleet Command, Captain.", color: WHITE },
  ];
  stage.setMenu({ 1: "OPEN", 10: "IGNORE" });
  const choice = await stage.waitMenu();

  if (choice === 10) {
    lines = [
      { text: "CAPT. PICARD:", color: CYAN },
      { text: "I'll view it in my ready room, Mr. Data.", color: WHITE },
      { text: "Number One, you have the bridge.", color: WHITE },
    ];
    stage.setMenu({ 1: "CONTINUE" });
    await stage.waitMenu();
    stage.clearMenu();
    return "ignored";
  }

  // 2) Admiral Hamilton
  admiralShown = true;
  lines = [{ text: "ADMIRAL HAMILTON  ·  STARFLEET COMMAND", color: CYAN }];
  const full =
    "As of stardate 48020 we are at war with the Romulans. Half the fleet is away intercepting the " +
    "threat; the rest stand by. Your mission: search your assigned perimeter and destroy every Romulan " +
    `warbird before stardate ${game.state.deadline.toFixed(1)} — after which they will overpower Starfleet and take ` +
    "Federation headquarters. It is vital that you succeed.    — STARFLEET OUT —";
  typing = { full, shown: 0 };
  stage.onFrame((dt) => {
    star.update(dt, 0.05);
    if (typing) typing.shown = Math.min(typing.full.length, typing.shown + dt * 55);
    render();
  });
  stage.setMenu({ 1: "CONTINUE" });
  for (;;) {
    await stage.waitMenu();
    if (typing && typing.shown >= typing.full.length) break;
    if (typing) typing.shown = typing.full.length; // first click finishes the typing
  }
  stage.clearMenu();
  return "opened";
}

function wrap(text: string, max: number): string[] {
  const words = text.split(" ");
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > max) {
      out.push(line);
      line = w;
    } else {
      line = (line + " " + w).trim();
    }
  }
  if (line) out.push(line);
  return out;
}
