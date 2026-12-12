import type { GameState } from "../game/types";

/**
 * Short-range sensors drawn as a tactical radar for the current quadrant.
 * Every object has a distinct SHAPE and a letter label as well as a colour, so
 * the display stays readable without relying on colour alone.
 */
const COLORS = {
  bg: "#05080f",
  grid: "#16233f",
  gridEdge: "#2b3f66",
  enterprise: "#66ccff",
  enemy: "#ff7b7b",
  starbase: "#ffcc66",
  star: "#ffe08a",
  label: "#dbe8ff",
};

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

  // Grid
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

  const center = (idx: number) => ({ x: ox + (idx - 0.5) * cell, y: oy });
  const cx = (col: number) => ox + (col - 0.5) * cell;
  const cy = (row: number) => oy + (row - 0.5) * cell;
  void center;

  // Entities from the sector grid (1-based rows/cols)
  for (let r = 1; r <= n; r++) {
    for (let c = 1; c <= n; c++) {
      const kind = state.sectors[r - 1]?.[c - 1];
      if (!kind || kind === "empty") continue;
      const x = cx(c);
      const y = cy(r);
      const rad = cell * 0.3;
      switch (kind) {
        case "ship":
          marker(ctx, x, y, rad, COLORS.enterprise, "triangle", "E");
          break;
        case "enemy":
          marker(ctx, x, y, rad, COLORS.enemy, "diamond", "K");
          break;
        case "starbase":
          marker(ctx, x, y, rad, COLORS.starbase, "square", "B");
          break;
        case "star":
          marker(ctx, x, y, rad * 0.9, COLORS.star, "star", "");
          break;
        case "planet":
          marker(ctx, x, y, rad * 0.8, COLORS.star, "circle", "P");
          break;
      }
    }
  }
}

type Shape = "triangle" | "diamond" | "square" | "star" | "circle";

function marker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  shape: Shape,
  label: string,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  switch (shape) {
    case "triangle":
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.9, y + r * 0.8);
      ctx.lineTo(x - r * 0.9, y + r * 0.8);
      ctx.closePath();
      ctx.fill();
      break;
    case "diamond":
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill();
      break;
    case "square":
      ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
      ctx.stroke();
      ctx.moveTo(x - r * 0.85, y);
      ctx.lineTo(x + r * 0.85, y);
      ctx.moveTo(x, y - r * 0.85);
      ctx.lineTo(x, y + r * 0.85);
      ctx.stroke();
      break;
    case "circle":
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "star": {
      for (let i = 0; i < 10; i++) {
        const ang = (Math.PI / 5) * i - Math.PI / 2;
        const rr = i % 2 === 0 ? r : r * 0.45;
        const px = x + Math.cos(ang) * rr;
        const py = y + Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  if (label) {
    ctx.fillStyle = "#05080f";
    ctx.font = `bold ${Math.round(r * 0.95)}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x, y + r * 0.08);
  }
  ctx.restore();
}
