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
