import type { Rect } from "./stage";

interface Star {
  x: number; // 0..1 across the rect
  y: number; // 0..1 down the rect
  z: number; // depth 0.2 (far) .. 1 (near)
}

/** A parallax starfield that drifts slowly at impulse and streaks at warp. */
export class Starfield {
  private stars: Star[] = [];

  constructor(count = 160) {
    for (let i = 0; i < count; i++) {
      this.stars.push({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8 });
    }
  }

  /** speed: ~0.02 idle drift, up to ~1.5 at high warp. */
  update(dt: number, speed: number): void {
    for (const s of this.stars) {
      s.x -= speed * s.z * dt;
      if (s.x < 0) {
        s.x += 1;
        s.y = Math.random();
        s.z = 0.2 + Math.random() * 0.8;
      }
    }
  }

  /**
   * A radial "jump to warp" tunnel: streaks shoot outward from the centre of
   * the viewscreen, the way a ship diving to warp looks. Driven by a clock so
   * it animates during a sector/quadrant change.
   */
  drawWarp(ctx: CanvasRenderingContext2D, r: Rect, t: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.fillStyle = "#01030a";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const maxR = Math.hypot(r.w, r.h) / 2;
    ctx.lineCap = "round";
    for (const s of this.stars) {
      // Each star gets a fixed angle; its radius races outward and wraps.
      const ang = s.x * Math.PI * 2;
      const prog = (s.y + t * (0.6 + s.z)) % 1; // 0 (centre) .. 1 (edge)
      const near = prog * prog; // accelerate toward the rim
      const rr = near * maxR;
      const len = (18 + s.z * 90) * (0.25 + near);
      const x0 = cx + Math.cos(ang) * rr;
      const y0 = cy + Math.sin(ang) * rr;
      const x1 = cx + Math.cos(ang) * (rr + len);
      const y1 = cy + Math.sin(ang) * (rr + len);
      const a = 0.15 + near * 0.8;
      ctx.strokeStyle = `rgba(${170 + s.z * 85},${205 + s.z * 40},255,${a})`;
      ctx.lineWidth = 0.6 + s.z * 2 * near;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    // bright core flash at the tunnel mouth
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.5);
    g.addColorStop(0, "rgba(200,230,255,0.35)");
    g.addColorStop(1, "rgba(200,230,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, r: Rect, speed: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.fillStyle = "#01030a";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const streak = Math.min(1, speed) * 60;
    for (const s of this.stars) {
      const x = r.x + s.x * r.w;
      const y = r.y + s.y * r.h;
      const b = 0.3 + s.z * 0.7;
      if (streak > 2) {
        ctx.strokeStyle = `rgba(${200 + s.z * 55},${220},${255},${b})`;
        ctx.lineWidth = s.z * 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + streak * s.z, y);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(${200 + s.z * 55},${225},${255},${b})`;
        const size = s.z * 1.8;
        ctx.fillRect(x, y, size, size);
      }
    }
    ctx.restore();
  }
}
