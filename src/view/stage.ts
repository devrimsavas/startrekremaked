/**
 * The presentation hub: a high-resolution canvas with a fixed design space that
 * is scaled to fit the window, the bridge layout regions, a render loop for
 * animation, and a unified input model where every menu works with BOTH the
 * function keys / number keys AND the mouse.
 */

export const DESIGN = { w: 1280, h: 720 } as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Bridge layout in design coordinates. */
export const LAYOUT = {
  header: { x: 0, y: 0, w: 1280, h: 58 },
  viewscreen: { x: 150, y: 74, w: 980, h: 352 },
  srs: { x: 24, y: 446, w: 420, h: 250 },
  message: { x: 464, y: 446, w: 792, h: 214 },
  menuBar: { x: 0, y: 684, w: 1280, h: 36 },
} satisfies Record<string, Rect>;

export interface MenuSlot {
  label: string;
  enabled: boolean;
}

type FrameFn = (dt: number) => void;

export class Stage {
  readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  private offX = 0;
  private offY = 0;
  private last = performance.now();
  private frameFn: FrameFn | null = null;

  private slots: (MenuSlot | null)[] = new Array(10).fill(null);
  private menuResolver: ((slot: number) => void) | null = null;
  private keyResolvers: { accept: (k: KeyInput) => boolean; resolve: (k: KeyInput) => void }[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    this.resize();
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (e) => this.onKey(e));
    canvas.addEventListener("click", (e) => this.onClick(e));
    canvas.addEventListener("mousemove", (e) => this.onMove(e));
    requestAnimationFrame(this.loop);
  }

  // ----------------------------------------------------------- sizing

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = this.canvas.clientWidth || window.innerWidth;
    const ch = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);
    this.scale = Math.min(this.canvas.width / DESIGN.w, this.canvas.height / DESIGN.h);
    this.offX = (this.canvas.width - DESIGN.w * this.scale) / 2;
    this.offY = (this.canvas.height - DESIGN.h * this.scale) / 2;
  }

  private toDesign(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / rect.width;
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return { x: (px - this.offX) / this.scale, y: (py - this.offY) / this.scale };
  }

  // ----------------------------------------------------------- loop

  onFrame(fn: FrameFn | null): void {
    this.frameFn = fn;
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#02030a";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offX, this.offY);
    // clip to the design rect
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, DESIGN.w, DESIGN.h);
    ctx.clip();
    if (this.frameFn) this.frameFn(dt);
    this.drawMenuBar();
    ctx.restore();
    requestAnimationFrame(this.loop);
  };

  // ----------------------------------------------------------- menu (keyboard + mouse)

  setMenu(slots: Record<number, string>): void {
    this.slots = new Array(10).fill(null);
    for (const [k, label] of Object.entries(slots)) {
      const i = Number(k) - 1;
      if (i >= 0 && i < 10) this.slots[i] = { label, enabled: true };
    }
  }

  clearMenu(): void {
    this.slots = new Array(10).fill(null);
  }

  /** Resolve with the chosen slot number (1..10) from a key or a click. */
  waitMenu(): Promise<number> {
    return new Promise((resolve) => {
      this.menuResolver = resolve;
    });
  }

  /** Force a pending waitMenu to resolve with 0 (e.g. the game ended while waiting). */
  cancelMenu(): void {
    const r = this.menuResolver;
    if (r) {
      this.menuResolver = null;
      r(0);
    }
  }

  private chooseSlot(slot: number): void {
    const s = this.slots[slot - 1];
    if (!s || !s.enabled) return;
    const r = this.menuResolver;
    if (r) {
      this.menuResolver = null;
      r(slot);
    }
  }

  private drawMenuBar(): void {
    const { ctx } = this;
    const bar = LAYOUT.menuBar;
    const slotW = bar.w / 10;
    for (let i = 0; i < 10; i++) {
      const x = bar.x + i * slotW;
      const slot = this.slots[i];
      const active = !!slot && slot.enabled;
      ctx.fillStyle = active ? "#ff9f43" : "#121a2b";
      ctx.fillRect(x + 2, bar.y + 2, slotW - 4, bar.h - 4);
      ctx.fillStyle = active ? "#1a0f05" : "#3b465f";
      ctx.font = "700 13px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const num = i === 9 ? "10" : String(i + 1);
      ctx.fillText(num, x + 8, bar.y + bar.h / 2);
      if (slot) {
        ctx.textAlign = "center";
        ctx.fillText(slot.label, x + slotW / 2 + 6, bar.y + bar.h / 2);
      }
    }
  }

  // ----------------------------------------------------------- key input

  waitKey(accept: (k: KeyInput) => boolean = () => true): Promise<KeyInput> {
    return new Promise((resolve) => {
      this.keyResolvers.push({ accept, resolve });
    });
  }

  private onKey(e: KeyboardEvent): void {
    const k = toKey(e);
    if (!k) return;
    e.preventDefault();
    // menu: function keys and number keys select a slot
    if (this.menuResolver && k.slot) this.chooseSlot(k.slot);
    // generic key waiters
    const waiters = this.keyResolvers;
    this.keyResolvers = [];
    let handled = false;
    for (const w of waiters) {
      if (!handled && w.accept(k)) {
        handled = true;
        w.resolve(k);
      } else {
        this.keyResolvers.push(w);
      }
    }
  }

  private onClick(e: MouseEvent): void {
    const p = this.toDesign(e.clientX, e.clientY);
    const bar = LAYOUT.menuBar;
    if (p.y >= bar.y && p.y <= bar.y + bar.h) {
      const slotW = bar.w / 10;
      const slot = Math.floor((p.x - bar.x) / slotW) + 1;
      if (slot >= 1 && slot <= 10) this.chooseSlot(slot);
    }
  }

  private onMove(e: MouseEvent): void {
    const p = this.toDesign(e.clientX, e.clientY);
    const bar = LAYOUT.menuBar;
    let over = false;
    if (p.y >= bar.y && p.y <= bar.y + bar.h) {
      const slotW = bar.w / 10;
      const slot = Math.floor((p.x - bar.x) / slotW);
      if (slot >= 0 && slot < 10 && this.slots[slot]?.enabled) over = true;
    }
    this.canvas.style.cursor = over ? "pointer" : "default";
  }

  // ----------------------------------------------------------- draw helpers

  text(x: number, y: number, s: string, color: string, font = "16px ui-monospace, monospace", align: CanvasTextAlign = "left"): void {
    this.ctx.fillStyle = color;
    this.ctx.font = font;
    this.ctx.textAlign = align;
    this.ctx.textBaseline = "alphabetic";
    this.ctx.fillText(s, x, y);
  }

  panel(r: Rect, fill: string, stroke?: string): void {
    const { ctx } = this;
    ctx.fillStyle = fill;
    roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      roundRect(ctx, r.x, r.y, r.w, r.h, 10);
      ctx.stroke();
    }
  }
}

export interface KeyInput {
  name: string;
  /** Menu slot 1..10 if this key maps to one (F1..F10 or digits). */
  slot: number | null;
}

function toKey(e: KeyboardEvent): KeyInput | null {
  const fnMatch = /^F(\d{1,2})$/.exec(e.key);
  if (fnMatch) {
    const n = Number(fnMatch[1]);
    return { name: e.key, slot: n >= 1 && n <= 10 ? n : null };
  }
  if (/^[0-9]$/.test(e.key)) {
    const d = Number(e.key);
    return { name: e.key, slot: d === 0 ? 10 : d };
  }
  if (e.key === "Enter" || e.key === " " || e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Escape") {
    return { name: e.key === " " ? "Space" : e.key, slot: null };
  }
  return null;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }
}
