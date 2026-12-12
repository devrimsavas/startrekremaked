import type { GameState } from "../game/types";

/**
 * Short-range sensors drawn as a tactical display for the current quadrant.
 * Every object is a recognisable silhouette (starship, raider, station, star),
 * so its identity reads from the shape alone — no reliance on colour.
 */
const COLORS = {
  bg: "#05080f",
  grid: "#16233f",
  gridEdge: "#2b3f66",
  enterprise: "#8fd0ff",
  enemy: "#ff7b7b",
  starbase: "#ffcc66",
  star: "#ffe08a",
  planet: "#9ad2b0",
};

const TAU = Math.PI * 2;

export type ObjectKind = "enterprise" | "enemy" | "starbase" | "star" | "planet";

export function drawTactical(canvas: HTMLCanvasElement, state: GameState): void {
  const ctx = canvas.getContext("2d")!;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);

  const n = 8;
  const margin = Math.round(Math.min(W, H) * 0.06);
  const size = Math.min(W, H) - margin * 2;
  const cell = size / n;
  const ox = (W - cell * n) / 2;
  const oy = (H - cell * n) / 2;

  ctx.lineWidth = 1;
  for (let i = 0; i <= n; i++) {
    ctx.strokeStyle = i === 0 || i === n ? COLORS.gridEdge : COLORS.grid;
    ctx.beginPath();
    ctx.moveTo(ox + i * cell, oy);
    ctx.lineTo(ox + i * cell, oy + n * cell);
    ctx.moveTo(ox, oy + i * cell);
    ctx.lineTo(ox + n * cell, oy + i * cell);
    ctx.stroke();
  }

  const cx = (col: number) => ox + (col - 0.5) * cell;
  const cy = (row: number) => oy + (row - 0.5) * cell;

  for (let r = 1; r <= n; r++) {
    for (let c = 1; c <= n; c++) {
      const kind = state.sectors[r - 1]?.[c - 1];
      if (!kind || kind === "empty") continue;
      const map: Record<string, ObjectKind | undefined> = {
        ship: "enterprise",
        enemy: "enemy",
        starbase: "starbase",
        star: "star",
        planet: "planet",
      };
      const obj = map[kind];
      if (obj) drawObject(ctx, cx(c), cy(r), cell * 0.4, obj);
    }
  }
}

/** Draw one recognisable object centred at (x,y) within radius s. Reused by the legend. */
export function drawObject(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, kind: ObjectKind): void {
  ctx.save();
  ctx.translate(x, y);
  switch (kind) {
    case "enterprise":
      enterprise(ctx, s);
      break;
    case "enemy":
      raider(ctx, s);
      break;
    case "starbase":
      station(ctx, s);
      break;
    case "star":
      star(ctx, s);
      break;
    case "planet":
      planet(ctx, s);
      break;
  }
  ctx.restore();
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  } else {
    ctx.fillRect(x, y, w, h);
  }
}

/** Federation-style starship seen from above: saucer, hull, two nacelles. */
function enterprise(ctx: CanvasRenderingContext2D, s: number): void {
  // faint "you are here" halo
  ctx.fillStyle = "rgba(143,208,255,0.12)";
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.15, 0, TAU);
  ctx.fill();

  ctx.fillStyle = COLORS.enterprise;
  // nacelles
  rr(ctx, -s * 0.9, -s * 0.2, s * 0.26, s * 1.0, s * 0.12);
  rr(ctx, s * 0.64, -s * 0.2, s * 0.26, s * 1.0, s * 0.12);
  // struts
  rr(ctx, -s * 0.64, s * 0.1, s * 0.5, s * 0.16, s * 0.05);
  rr(ctx, s * 0.14, s * 0.1, s * 0.5, s * 0.16, s * 0.05);
  // engineering hull
  rr(ctx, -s * 0.14, -s * 0.15, s * 0.28, s * 0.95, s * 0.12);
  // saucer
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.45, s * 0.6, s * 0.4, 0, 0, TAU);
  ctx.fill();
  // bridge dot
  ctx.fillStyle = "#06101f";
  ctx.beginPath();
  ctx.arc(0, -s * 0.45, s * 0.12, 0, TAU);
  ctx.fill();
}

/** Hostile raider: a swept-wing silhouette, clearly not the Enterprise. */
function raider(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.fillStyle = COLORS.enemy;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.7); // nose
  ctx.lineTo(s * 0.9, s * 0.55); // right wingtip
  ctx.lineTo(s * 0.28, s * 0.32);
  ctx.lineTo(0, s * 0.75); // tail
  ctx.lineTo(-s * 0.28, s * 0.32);
  ctx.lineTo(-s * 0.9, s * 0.55); // left wingtip
  ctx.closePath();
  ctx.fill();
  // cockpit
  ctx.fillStyle = "#3a0d0d";
  ctx.beginPath();
  ctx.arc(0, -s * 0.05, s * 0.16, 0, TAU);
  ctx.fill();
}

/** Starbase: a ringed spacedock with a central hub and docking spokes. */
function station(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.strokeStyle = COLORS.starbase;
  ctx.fillStyle = COLORS.starbase;
  ctx.lineWidth = s * 0.14;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.72, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (TAU / 4) * i + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * s * 0.28, Math.sin(a) * s * 0.28);
    ctx.lineTo(Math.cos(a) * s * 0.72, Math.sin(a) * s * 0.72);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.3, 0, TAU);
  ctx.fill();
}

/** A star with a soft glow and points. */
function star(ctx: CanvasRenderingContext2D, s: number): void {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s);
  g.addColorStop(0, "rgba(255,224,138,0.95)");
  g.addColorStop(0.5, "rgba(255,200,100,0.35)");
  g.addColorStop(1, "rgba(255,200,100,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, s, 0, TAU);
  ctx.fill();
  ctx.fillStyle = COLORS.star;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (TAU / 8) * i - Math.PI / 2;
    const rr2 = i % 2 === 0 ? s * 0.55 : s * 0.22;
    const px = Math.cos(a) * rr2;
    const py = Math.sin(a) * rr2;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/** A shaded planet with a thin ring. */
function planet(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.fillStyle = COLORS.planet;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.6, 0, TAU);
  ctx.fill();
  // shadow crescent
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.arc(s * 0.2, 0, s * 0.6, 0, TAU);
  ctx.fill();
  // ring
  ctx.strokeStyle = "rgba(154,210,176,0.8)";
  ctx.lineWidth = s * 0.07;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.95, s * 0.3, 0, 0, TAU);
  ctx.stroke();
}
