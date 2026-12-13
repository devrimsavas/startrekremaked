/** Vector art for the viewscreen: the Starfleet emblem, the admiral, and ships. */

const TAU = Math.PI * 2;

/** United Federation of Planets emblem: a wreath around a star field. */
export function drawUFP(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color = "#7fe3ff"): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1, r * 0.03);
  // laurel wreath (two arcs with leaves)
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, side === -1 ? Math.PI * 0.55 : Math.PI * 0.45, side === -1 ? Math.PI * 1.45 : Math.PI * -0.45, side === -1);
    ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.6 + i * 0.12) * side;
      const lx = Math.cos(a) * r * 0.82;
      const ly = Math.sin(a) * r * 0.82;
      ctx.beginPath();
      ctx.ellipse(lx, ly, r * 0.1, r * 0.04, a, 0, TAU);
      ctx.fill();
    }
  }
  // inner oval field
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.55, r * 0.42, 0, 0, TAU);
  ctx.stroke();
  // stars + crosshair
  for (let i = 0; i < 12; i++) {
    const a = (TAU / 12) * i;
    const rr = r * (0.15 + 0.22 * ((i % 3) / 2));
    ctx.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, r * 0.025, r * 0.025);
  }
  ctx.lineWidth = r * 0.02;
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, 0);
  ctx.lineTo(r * 0.5, 0);
  ctx.moveTo(0, -r * 0.38);
  ctx.lineTo(0, r * 0.38);
  ctx.stroke();
  ctx.restore();
}

/** A stylised Starfleet admiral on the viewscreen (head and shoulders). */
export function drawAdmiral(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  // shoulders / uniform
  ctx.fillStyle = "#12304a";
  ctx.beginPath();
  ctx.moveTo(-s * 1.2, s * 1.4);
  ctx.quadraticCurveTo(-s * 1.1, s * 0.3, 0, s * 0.25);
  ctx.quadraticCurveTo(s * 1.1, s * 0.3, s * 1.2, s * 1.4);
  ctx.closePath();
  ctx.fill();
  // red command panel + rank pips
  ctx.fillStyle = "#8a1f1f";
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, s * 0.5);
  ctx.quadraticCurveTo(0, s * 0.35, s * 0.5, s * 0.5);
  ctx.lineTo(s * 0.5, s * 1.4);
  ctx.lineTo(-s * 0.5, s * 1.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffd166";
  for (let i = 0; i < 4; i++) ctx.fillRect(-s * 0.1, s * 0.62 + i * s * 0.16, s * 0.2, s * 0.08);
  // neck + head
  ctx.fillStyle = "#c9926b";
  ctx.fillRect(-s * 0.28, -s * 0.1, s * 0.56, s * 0.5);
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.5, s * 0.55, s * 0.65, 0, 0, TAU);
  ctx.fill();
  // hair + brow
  ctx.fillStyle = "#6a6f78";
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.78, s * 0.56, s * 0.4, 0, Math.PI, TAU);
  ctx.fill();
  // eyes
  ctx.fillStyle = "#1a1208";
  ctx.beginPath();
  ctx.arc(-s * 0.22, -s * 0.48, s * 0.07, 0, TAU);
  ctx.arc(s * 0.22, -s * 0.48, s * 0.07, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Romulan warbird: broad swept wings, a forward head — distinct from the Enterprise. */
export function drawWarbird(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, color = "#7fd99a"): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.2); // head front
  ctx.quadraticCurveTo(s * 0.3, -s * 0.2, s * 0.25, s * 0.1);
  ctx.quadraticCurveTo(s * 1.1, s * 0.1, s * 1.25, s * 0.7); // right wing forward
  ctx.quadraticCurveTo(s * 0.6, s * 0.55, s * 0.18, s * 0.75); // wing trailing
  ctx.lineTo(0, s * 0.6);
  ctx.lineTo(-s * 0.18, s * 0.75);
  ctx.quadraticCurveTo(-s * 0.6, s * 0.55, -s * 1.25, s * 0.7);
  ctx.quadraticCurveTo(-s * 1.1, s * 0.1, -s * 0.25, s * 0.1);
  ctx.quadraticCurveTo(-s * 0.3, -s * 0.2, 0, -s * 0.2);
  ctx.closePath();
  ctx.fill();
  // head cockpit
  ctx.fillStyle = "#1e3a28";
  ctx.beginPath();
  ctx.ellipse(0, s * 0.02, s * 0.14, s * 0.2, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Federation starship seen banking across the viewscreen (3/4 view). */
export function drawFederationShip(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#cfe3ff";
  // saucer
  ctx.beginPath();
  ctx.ellipse(s * 0.5, -s * 0.1, s * 0.7, s * 0.34, -0.2, 0, TAU);
  ctx.fill();
  // hull
  ctx.strokeStyle = "#cfe3ff";
  ctx.lineWidth = s * 0.22;
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, s * 0.15);
  ctx.lineTo(-s * 0.9, s * 0.5);
  ctx.stroke();
  // nacelle
  ctx.lineWidth = s * 0.16;
  ctx.strokeStyle = "#9fc3ff";
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, s * 0.45);
  ctx.lineTo(-s * 1.0, s * 0.8);
  ctx.stroke();
  ctx.fillStyle = "#6fa8ff";
  ctx.beginPath();
  ctx.arc(-s * 1.0, s * 0.8, s * 0.1, 0, TAU);
  ctx.fill();
  ctx.restore();
}
