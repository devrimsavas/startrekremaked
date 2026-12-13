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

function drawCockpit(stage: Stage, img: HTMLImageElement): void {
  const { ctx } = stage;
  ctx.fillStyle = "#02040a";
  ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
  const Z = 1.22;
  const dw = DESIGN.w * Z;
  const dh = DESIGN.h * Z;
  ctx.drawImage(img, (DESIGN.w - dw) / 2, (DESIGN.h - dh) / 2, dw, dh);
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
  stage.text(24, 46, "SUB-SPACE TRANSMISSION DECK  //  AUDIO-VISUAL REPLAY", "#6f80a6", "12px ui-monospace, monospace");
  ctx.strokeStyle = "#2a3c5e";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, h.h - 1);
  ctx.lineTo(h.w, h.h - 1);
  ctx.stroke();
}

function drawTransmission(stage: Stage, lines: Line[], typing: Typing, repeatHint: boolean): void {
  const { ctx } = stage;
  const v = LAYOUT.viewscreen;
  const bw = v.w - 120;
  const bx = v.x + 60;
  const bh = 128;
  const by = v.y + v.h - bh - 18;
  ctx.fillStyle = "rgba(5,14,26,0.85)";
  roundRect(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  ctx.strokeStyle = "#5fd0ff";
  ctx.lineWidth = 1.5;
  roundRect(ctx, bx, by, bw, bh, 10);
  ctx.stroke();
  let y = by + 28;
  const x = bx + 22;
  for (const l of lines) {
    stage.text(x, y, l.text, l.color, "700 14px ui-monospace, monospace");
    y += 22;
  }
  if (typing) {
    const shown = typing.full.slice(0, Math.floor(typing.shown));
    for (const line of wrap(shown, 82)) {
      stage.text(x, y, line, "#dbe6ff", "14px ui-monospace, monospace");
      y += 20;
    }
  }
  if (repeatHint) {
    stage.text(bx + bw - 22, by + bh - 12, "PRESS  1  TO CONTINUE", "#ff9f43", "600 12px ui-monospace, monospace", "right");
  }
}

/** The cinematic opening: Data announces a priority message, then Admiral Hamilton's briefing. */
export async function runIntro(stage: Stage, star: Starfield, game: Game, images: GameImages): Promise<IntroResult> {
  let admiralShown = false;
  let lines: Line[] = [];
  let typing: Typing = null;

  const drawAdmiralScene = (): void => {
    const v = LAYOUT.viewscreen;
    drawEmblem(stage.ctx, v.x + 150, v.y + v.h / 2 - 12, 62);
    drawEmblem(stage.ctx, v.x + v.w - 150, v.y + v.h / 2 - 12, 62);
    drawContain(stage.ctx, images.admiral, v.x + v.w / 2, v.y + v.h / 2 + 10, v.w * 0.4, v.h * 1.1);
  };

  const render = (): void => {
    const v = LAYOUT.viewscreen;
    drawCockpit(stage, images.bridge);
    if (!admiralShown) star.draw(stage.ctx, v, 0.05);
    if (admiralShown) drawAdmiralScene();
    drawHeaderBar(stage);
    drawTransmission(stage, lines, typing, admiralShown);
  };

  stage.onFrame((dt) => {
    star.update(dt, 0.05);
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
