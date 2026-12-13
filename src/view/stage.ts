/**
 * The presentation hub: a high-resolution canvas scaled to fit the window, the
 * bridge layout, a render loop, a header toolbar (sound/zoom/CRT/about), a CRT
 * overlay, simple sound, and a unified input model where every control works
 * with BOTH the keyboard (function/number keys) AND the mouse.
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
  // The cockpit fills the band above the panels and now shows the window AND the
  // console desks; the viewscreen rect is the window inside that framing.
  viewscreen: { x: 212, y: 66, w: 856, h: 196 },
  srs: { x: 24, y: 470, w: 392, h: 208 },
  message: { x: 436, y: 470, w: 820, h: 208 },
  menuBar: { x: 0, y: 684, w: 1280, h: 36 },
} satisfies Record<string, Rect>;

export interface KeyInput {
  name: string;
  slot: number | null;
}

type FrameFn = (dt: number) => void;

interface MenuSlot {
  label: string;
}

interface ToolButton {
  key: "sound" | "zoom" | "crt" | "about";
  label: () => string;
  rect: Rect;
}

export class Stage {
  readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  private offX = 0;
  private offY = 0;
  private last = performance.now();
  private frameFn: FrameFn | null = null;

  private slots: (MenuSlot | null)[] = new Array(10).fill(null);
  private hotspots: { x: number; y: number; r: number; slot: number }[] = [];
  private menuResolver: ((slot: number) => void) | null = null;
  private keyResolvers: { accept: (k: KeyInput) => boolean; resolve: (k: KeyInput) => void }[] = [];

  // toolbar + display options
  soundOn = false;
  crtOn = true;
  zoomFill = false;
  aboutOpen = false;
  private tools: ToolButton[];
  private audio: AudioContext | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    const bw = 116;
    const gap = 8;
    const y = 14;
    const h = 30;
    const right = DESIGN.w - 16;
    this.tools = [
      { key: "about", label: () => "ABOUT", rect: { x: right - bw, y, w: bw, h } },
      { key: "crt", label: () => `CRT: ${this.crtOn ? "ON" : "OFF"}`, rect: { x: right - 2 * bw - gap, y, w: bw, h } },
      { key: "zoom", label: () => `ZOOM: ${this.zoomFill ? "IN" : "FIT"}`, rect: { x: right - 3 * bw - 2 * gap, y, w: bw, h } },
      { key: "sound", label: () => `SOUND: ${this.soundOn ? "ON" : "OFF"}`, rect: { x: right - 4 * bw - 3 * gap, y, w: bw, h } },
    ];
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
    // The stage is ALWAYS fit so the navbar and menu bar stay fully on screen.
    // The ZOOM control only magnifies the viewscreen content (see Bridge.frame).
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
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, DESIGN.w, DESIGN.h);
    ctx.clip();
    if (this.frameFn) this.frameFn(dt);
    this.drawToolbar();
    this.drawMenuBar();
    if (this.aboutOpen) this.drawAbout();
    ctx.restore();
    if (this.crtOn) this.drawCrt();
    requestAnimationFrame(this.loop);
  };

  // ----------------------------------------------------------- toolbar

  private drawToolbar(): void {
    const { ctx } = this;
    for (const t of this.tools) {
      const r = t.rect;
      ctx.fillStyle = "#13203a";
      roundRect(ctx, r.x, r.y, r.w, r.h, 6);
      ctx.fill();
      ctx.strokeStyle = "#2f4a70";
      ctx.lineWidth = 1.5;
      roundRect(ctx, r.x, r.y, r.w, r.h, 6);
      ctx.stroke();
      ctx.fillStyle = "#9fd0ff";
      ctx.font = "700 12px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t.label(), r.x + r.w / 2, r.y + r.h / 2 + 1);
    }
  }

  private drawAbout(): void {
    const { ctx } = this;
    ctx.fillStyle = "rgba(2,4,12,0.95)";
    ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
    // frame
    const bx = 96;
    const bw = DESIGN.w - 192;
    ctx.fillStyle = "rgba(6,13,24,0.9)";
    roundRect(ctx, bx, 30, bw, DESIGN.h - 60, 12);
    ctx.fill();
    ctx.strokeStyle = "#2f6fb0";
    ctx.lineWidth = 1.5;
    roundRect(ctx, bx, 30, bw, DESIGN.h - 60, 12);
    ctx.stroke();
    ctx.textBaseline = "alphabetic";

    const left = bx + 40;
    const colR = bx + bw / 2 + 24;
    const txt = (s: string, x: number, y: number, col: string, font: string, align: CanvasTextAlign = "left"): void => {
      ctx.fillStyle = col;
      ctx.font = font;
      ctx.textAlign = align;
      ctx.fillText(s, x, y);
    };
    const GOLD = "#ff9f43";
    const CYAN = "#8fd0ff";
    const WHITE = "#d8e4fb";
    const MUT = "#8495b8";

    txt("STAR TREK — THE ROMULAN ENCROACHMENT", DESIGN.w / 2, 72, GOLD, "800 24px ui-monospace, monospace", "center");
    txt("A browser port of Jack L. Hamilton's GW-BASIC Next Generation game (1993–95).", DESIGN.w / 2, 98, MUT, "13px ui-monospace, monospace", "center");

    // THE GAME
    txt("■ THE GAME", left, 140, CYAN, "700 15px ui-monospace, monospace");
    const game = [
      "Romulan warbirds have crossed into Federation",
      "space. As captain of the Enterprise-D, destroy",
      "every one before the deadline stardate. The galaxy",
      "is 8×8 quadrants, each an 8×8 grid of sectors.",
      "Warp, scan, split energy between shields and",
      "reserve, fight, and dock at a starbase to repair.",
    ];
    let y = 166;
    for (const l of game) {
      txt(l, left, y, WHITE, "13px ui-monospace, monospace");
      y += 21;
    }

    // CONTROLS (left column)
    txt("■ CONTROLS", left, 320, CYAN, "700 15px ui-monospace, monospace");
    const controls: [string, string][] = [
      ["MENU", "Keys 1–0 or the bottom bar. Mouse works too."],
      ["NAVIGATION", "Tap a heading on the compass, then a distance."],
      ["WARP / IMPULSE", "Warp moves quadrants, impulse moves sectors."],
      ["WEAPONS", "Phasers (pick power) or photon torpedoes."],
      ["SHIELDS", "Raise / lower gradually; stays open until EXIT."],
      ["ENGINEERING", "DIVERT power to reserve, BOOST to repair."],
      ["CANCEL", "Key 10 backs out of any menu."],
    ];
    y = 348;
    for (const [k, v] of controls) {
      txt(k, left, y, GOLD, "700 12px ui-monospace, monospace");
      txt(v, left + 150, y, WHITE, "12px ui-monospace, monospace");
      y += 24;
    }

    // A SHORT HISTORY (right column)
    txt("■ A SHORT HISTORY", colR, 140, CYAN, "700 15px ui-monospace, monospace");
    const history: [string, string][] = [
      ["1971", "Mike Mayfield writes Star Trek in BASIC on a mainframe."],
      ["1973", "David H. Ahl ports it; it appears in 101 BASIC Computer Games."],
      ["1974", "Bob Leedom expands it into Super Star Trek."],
      ["1978", "Ahl publishes Super Star Trek (Creative Computing)."],
      ["1993–95", "Jack L. Hamilton, aged 15, turns it into a Next Generation"],
      ["", "game in GW-BASIC with hand-drawn CGA graphics."],
      ["2026", "This browser port in TypeScript, keeping Jack's design."],
    ];
    y = 170;
    for (const [yr, ev] of history) {
      if (yr) txt(yr, colR, y, GOLD, "700 12px ui-monospace, monospace");
      txt(ev, colR + 76, y, WHITE, "12px ui-monospace, monospace");
      y += 24;
    }

    txt("Respect to the masters — Mike Mayfield · David H. Ahl · Jack L. Hamilton", DESIGN.w / 2, DESIGN.h - 74, CYAN, "600 13px ui-monospace, monospace", "center");
    txt("Click or press any key to return.", DESIGN.w / 2, DESIGN.h - 48, MUT, "12px ui-monospace, monospace", "center");
  }

  private drawCrt(): void {
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = "#000";
    for (let y = 0; y < canvas.height; y += 3) ctx.fillRect(0, y, canvas.width, 1);
    ctx.globalAlpha = 1;
    // subtle vignette
    const g = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.height * 0.3, canvas.width / 2, canvas.height / 2, canvas.height * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // ----------------------------------------------------------- menu bar

  setMenu(slots: Record<number, string>): void {
    this.slots = new Array(10).fill(null);
    this.hotspots = [];
    for (const [k, label] of Object.entries(slots)) {
      const i = Number(k) - 1;
      if (i >= 0 && i < 10) this.slots[i] = { label };
    }
  }

  /**
   * Register clickable circular targets inside a panel (compass points, knobs,
   * action chips). Each resolves the current menu like its number key, so the
   * same slot works from the panel, the bottom bar and the keyboard.
   */
  setHotspots(spots: { x: number; y: number; r: number; slot: number }[]): void {
    this.hotspots = spots;
  }

  clearMenu(): void {
    this.slots = new Array(10).fill(null);
    this.hotspots = [];
  }

  waitMenu(): Promise<number> {
    return new Promise((resolve) => {
      this.menuResolver = resolve;
    });
  }

  cancelMenu(): void {
    const r = this.menuResolver;
    if (r) {
      this.menuResolver = null;
      r(0);
    }
  }

  private chooseSlot(slot: number): void {
    const valid = !!this.slots[slot - 1] || this.hotspots.some((h) => h.slot === slot);
    if (!valid) return;
    const r = this.menuResolver;
    if (r) {
      this.menuResolver = null;
      this.playSound("select");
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
      const active = !!slot;
      // body
      ctx.fillStyle = active ? "#ff9f43" : "#0c1424";
      roundRect(ctx, x + 2, bar.y + 1, slotW - 4, bar.h - 2, 6);
      ctx.fill();
      // number chip
      ctx.fillStyle = active ? "#1a0f05" : "#2a3852";
      ctx.font = "800 15px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(i === 9 ? "10" : String(i + 1), x + 10, bar.y + bar.h / 2 + 1);
      if (slot) {
        ctx.fillStyle = "#1a0f05";
        ctx.font = "800 14px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(slot.label, x + slotW / 2 + 8, bar.y + bar.h / 2 + 1);
      }
    }
  }

  // ----------------------------------------------------------- input

  waitKey(accept: (k: KeyInput) => boolean = () => true): Promise<KeyInput> {
    return new Promise((resolve) => {
      this.keyResolvers.push({ accept, resolve });
    });
  }

  private onKey(e: KeyboardEvent): void {
    const k = toKey(e);
    if (!k) return;
    e.preventDefault();
    if (this.aboutOpen) {
      this.aboutOpen = false;
      return;
    }
    if (this.menuResolver && k.slot) this.chooseSlot(k.slot);
    const waiters = this.keyResolvers;
    this.keyResolvers = [];
    let handled = false;
    for (const w of waiters) {
      if (!handled && w.accept(k)) {
        handled = true;
        w.resolve(k);
      } else this.keyResolvers.push(w);
    }
  }

  private onClick(e: MouseEvent): void {
    const p = this.toDesign(e.clientX, e.clientY);
    if (this.aboutOpen) {
      this.aboutOpen = false;
      return;
    }
    // toolbar
    for (const t of this.tools) {
      if (inside(p, t.rect)) {
        this.onTool(t.key);
        return;
      }
    }
    // in-panel hotspots (compass points, knobs, action chips)
    for (const hs of this.hotspots) {
      if (Math.hypot(p.x - hs.x, p.y - hs.y) <= hs.r) {
        this.chooseSlot(hs.slot);
        return;
      }
    }
    // menu bar
    const bar = LAYOUT.menuBar;
    if (p.y >= bar.y && p.y <= bar.y + bar.h) {
      const slot = Math.floor((p.x - bar.x) / (bar.w / 10)) + 1;
      if (slot >= 1 && slot <= 10) this.chooseSlot(slot);
    }
  }

  private onMove(e: MouseEvent): void {
    const p = this.toDesign(e.clientX, e.clientY);
    let pointer = false;
    for (const t of this.tools) if (inside(p, t.rect)) pointer = true;
    for (const hs of this.hotspots) if (Math.hypot(p.x - hs.x, p.y - hs.y) <= hs.r) pointer = true;
    const bar = LAYOUT.menuBar;
    if (p.y >= bar.y && p.y <= bar.y + bar.h) {
      const slot = Math.floor((p.x - bar.x) / (bar.w / 10));
      if (slot >= 0 && slot < 10 && this.slots[slot]) pointer = true;
    }
    this.canvas.style.cursor = pointer ? "pointer" : "default";
  }

  private onTool(key: ToolButton["key"]): void {
    if (key === "sound") {
      this.soundOn = !this.soundOn;
      if (this.soundOn) this.playSound("select");
    } else if (key === "crt") this.crtOn = !this.crtOn;
    else if (key === "zoom") this.zoomFill = !this.zoomFill; // viewscreen-only magnify; no stage resize
    else if (key === "about") this.aboutOpen = true;
  }

  // ----------------------------------------------------------- sound

  playSound(kind: "select" | "fire" | "hit" | "warp" | "win" | "lose"): void {
    if (!this.soundOn) return;
    try {
      this.audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const ctx = this.audio;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const spec: Record<string, { f: number; to: number; d: number; type: OscillatorType; g: number }> = {
        select: { f: 660, to: 880, d: 0.06, type: "square", g: 0.05 },
        fire: { f: 900, to: 200, d: 0.18, type: "sawtooth", g: 0.08 },
        hit: { f: 160, to: 60, d: 0.3, type: "sawtooth", g: 0.1 },
        warp: { f: 200, to: 1200, d: 0.5, type: "sine", g: 0.07 },
        win: { f: 523, to: 1047, d: 0.5, type: "triangle", g: 0.09 },
        lose: { f: 300, to: 50, d: 0.8, type: "sawtooth", g: 0.1 },
      };
      const s = spec[kind]!;
      osc.type = s.type;
      osc.frequency.setValueAtTime(s.f, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, s.to), now + s.d);
      gain.gain.setValueAtTime(s.g, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + s.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(now + s.d);
    } catch {
      /* ignore */
    }
  }

  // ----------------------------------------------------------- draw helpers

  text(x: number, y: number, s: string, color: string, font = "16px ui-monospace, monospace", align: CanvasTextAlign = "left"): void {
    this.ctx.fillStyle = color;
    this.ctx.font = font;
    this.ctx.textAlign = align;
    this.ctx.textBaseline = "alphabetic";
    this.ctx.fillText(s, x, y);
  }
}

function inside(p: { x: number; y: number }, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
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
