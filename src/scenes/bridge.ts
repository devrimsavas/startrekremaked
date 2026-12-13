import { Game, SYSTEMS, System, quadrantName, COURSE_VECTORS, MAX_ENERGY, ENERGY_UNIT } from "../game";
import type { GameEvent, GameState, SystemId } from "../game";
import { drawChrome } from "../view/frame";
import { DESIGN, LAYOUT, roundRect, type Stage } from "../view/stage";
import { Starfield } from "../view/starfield";
import { drawObject, type ObjectKind } from "../render/tactical";
import { drawContain, type GameImages } from "../assets/images";

const GOLD = "#ff9f43";
const WHITE = "#e8eeff";
const MUTED = "#7f8db0";
const CYAN = "#8fd0ff";

interface LogLine {
  text: string;
  color: string;
}

export interface BridgeEnd {
  reason: string;
  rating: number;
}

const ROOT_MENU = {
  1: "NAV",
  2: "SENSORS",
  3: "WEAPONS",
  4: "SHIELDS",
  5: "WARP",
  6: "COMMS",
  7: "LOGS",
  8: "STATUS",
  9: "TACTICAL",
  10: "MENU",
};

type Panel =
  | { kind: "log" }
  | { kind: "nav"; mode: "warp" | "impulse" | "torpedo"; course: number | null; prompt: string; unit: string }
  | { kind: "shields" }
  | { kind: "damage" }
  | { kind: "chart"; scan: (number | null)[][] }
  | { kind: "weapons"; targets: number };

/** The bridge: dedicated command screens (NAV compass, shields, damage, chart) driven by the engine, keyboard + mouse. */
export class Bridge {
  private log: LogLine[] = [];
  private panel: Panel = { kind: "log" };
  private warpFx = 0;
  private flash = 0;
  private turnClock = 0;

  constructor(
    private readonly stage: Stage,
    private readonly star: Starfield,
    private readonly game: Game,
    private readonly images: GameImages,
  ) {}

  private get s(): GameState {
    return this.game.state;
  }

  async run(): Promise<BridgeEnd> {
    this.stage.onFrame((dt) => this.frame(dt));
    this.push({ text: "COMPUTER: Bridge ready, Captain. Awaiting orders.", color: WHITE });
    this.act(this.game.startMission());

    for (;;) {
      if (this.game.isOver && this.s.gameOver) {
        this.stage.clearMenu();
        this.stage.playSound(this.s.gameOver.reason === "won" ? "win" : "lose");
        return { reason: this.s.gameOver.reason, rating: this.game.rating() };
      }
      this.panel = { kind: "log" };
      this.stage.setMenu(ROOT_MENU);
      const sel = await this.stage.waitMenu();
      if (sel === 0) continue;
      await this.command(sel);
    }
  }

  private async command(sel: number): Promise<void> {
    const g = this.game;
    if (g.isOver) return;
    switch (sel) {
      case 1: {
        // NAV — impulse manoeuvre (course + distance in sectors)
        const p: Panel = { kind: "nav", mode: "impulse", course: null, prompt: "TAP A HEADING ON THE COMPASS", unit: "SECTORS" };
        this.panel = p;
        const course = await this.navPick("course");
        if (course === 0) return;
        p.course = course;
        p.prompt = "TAP A DISTANCE (SECTORS)";
        const dist = await this.navPick("distance");
        if (dist === 0) return;
        this.stage.playSound("warp");
        this.warpFx = 0.9;
        this.act(g.navigate(course, dist, { kind: "impulse" }));
        if (this.s.docked) this.act(g.repairAtStarbase());
        break;
      }
      case 5: {
        // WARP — faster-than-light jump (course + distance in quadrants)
        const p: Panel = { kind: "nav", mode: "warp", course: null, prompt: "TAP A HEADING ON THE COMPASS", unit: "QUADRANTS" };
        this.panel = p;
        const course = await this.navPick("course");
        if (course === 0) return;
        p.course = course;
        p.prompt = "TAP A DISTANCE (QUADRANTS)";
        const dist = await this.navPick("distance");
        if (dist === 0) return;
        this.stage.playSound("warp");
        this.warpFx = 1.4;
        this.act(g.navigate(course, dist, { kind: "warp", factor: 5 }));
        if (this.s.docked) this.act(g.repairAtStarbase());
        break;
      }
      case 3: {
        // WEAPONS — show the tactical/weapons panel, then choose phasers or torpedoes
        this.panel = { kind: "weapons", targets: this.s.enemiesHere };
        const w = await this.pickLabels(["PHASERS", "TORPEDO"]);
        if (w === 0) return;
        if (w === 1) {
          const max = g.phaserUnits();
          if (max <= 0) {
            this.push({ text: "WORF: Phasers unavailable — insufficient energy.", color: "#ff7b7b" });
            break;
          }
          const pick = await this.pickLabels(["QUARTER", "HALF", "THREE-QTR", "FULL"]);
          if (pick === 0) return;
          const units = Math.max(1, Math.round((max * pick) / 4));
          this.stage.playSound("fire");
          this.flash = 0.25;
          this.act(g.firePhasers(units));
        } else {
          const p: Panel = { kind: "nav", mode: "torpedo", course: null, prompt: "TAP A FIRING HEADING", unit: "" };
          this.panel = p;
          const course = await this.navPick("course");
          if (course === 0) return;
          p.course = course;
          this.stage.playSound("fire");
          this.flash = 0.2;
          this.act(g.fireTorpedo(course, 0));
        }
        break;
      }
      case 4: {
        // SHIELDS — hands-on manual control. setShields takes a value in ENERGY_UNIT
        // steps (0..total units), NOT raw energy, so we convert; one press nudges
        // the matrix by a few units for a smooth, gradual raise/lower that holds.
        this.panel = { kind: "shields" };
        for (;;) {
          this.stage.setMenu({ 1: "–  LOWER", 2: "+  RAISE", 10: "EXIT" });
          const k = this.shieldKnobs();
          this.stage.setHotspots([
            { x: k.lower.x, y: k.lower.y, r: k.lower.r, slot: 1 },
            { x: k.raise.x, y: k.raise.y, r: k.raise.r, slot: 2 },
          ]);
          const c = await this.stage.waitMenu();
          if (c === 10 || c === 0) break;
          const totalUnits = Math.round((this.s.shields + this.s.energy) / ENERGY_UNIT);
          const curUnits = Math.round(this.s.shields / ENERGY_UNIT);
          const step = Math.max(1, Math.round(totalUnits * 0.06)); // ~6% per press — gradual
          const next = c === 1 ? Math.max(0, curUnits - step) : Math.min(totalUnits, curUnits + step);
          this.act(g.setShields(next));
        }
        break;
      }
      case 2: {
        // SENSORS — long-range scan
        this.panel = { kind: "chart", scan: g.longRangeScan() };
        this.stage.setMenu({ 1: "CLOSE" });
        await this.stage.waitMenu();
        break;
      }
      case 9: {
        // TACTICAL — combat overview
        this.panel = { kind: "weapons", targets: this.s.enemiesHere };
        this.stage.setMenu({ 1: "CLOSE" });
        await this.stage.waitMenu();
        break;
      }
      case 8: {
        // STATUS / ENGINEERING — DIVERT pulls power from a healthy system into the
        // reserve; BOOST spends reserve to repair the most-damaged system. Both are
        // live: the panel stays open and the readouts update after each action.
        this.panel = { kind: "damage" };
        for (;;) {
          this.stage.setMenu({ 1: "DIVERT →", 2: "← BOOST", 10: "CLOSE" });
          const b = this.damageButtons();
          this.stage.setHotspots([
            { x: b.divert.x, y: b.divert.y, r: b.divert.r, slot: 1 },
            { x: b.boost.x, y: b.boost.y, r: b.boost.r, slot: 2 },
          ]);
          const c = await this.stage.waitMenu();
          if (c === 10 || c === 0) break;
          if (c === 1) {
            const sys = this.divertableSystem();
            if (!sys) {
              this.push({ text: "ENGINEERING: No system can spare power right now.", color: "#ffcc66" });
            } else {
              const res = g.divert(sys);
              this.consume(res.events);
              if (res.ok) this.push({ text: `ENGINEERING: Power diverted from ${SYSTEMS[sys - 1]} to reserve.`, color: "#6fd38a" });
            }
          } else {
            const sys = this.mostDamagedSystem();
            if (!sys) this.push({ text: "LaFORGE: All systems nominal — nothing to repair.", color: "#8ad28a" });
            else if (!g.canBoost()) this.push({ text: "ENGINEERING: Not enough reserve to boost repairs.", color: "#ffcc66" });
            else {
              this.act(g.boost(sys));
              this.push({ text: `LaFORGE: Boosting repairs on ${SYSTEMS[sys - 1]}.`, color: "#6fd38a" });
            }
          }
        }
        break;
      }
      case 6:
      case 7: {
        // COMMS / LOGS — bridge communication log
        this.panel = { kind: "log" };
        this.stage.setMenu({ 1: "CLOSE" });
        await this.stage.waitMenu();
        break;
      }
      case 10: {
        // MENU — abort / resign command
        const c = await this.pickLabels(["RESUME", "ABORT MISSION"]);
        if (c === 2) this.act(g.resign());
        break;
      }
    }
  }

  /**
   * Helm-style selection: the bottom bar shows only CANCEL, and the choice is
   * made by tapping the compass heading (course) or a distance chip inside the
   * NAVIGATION panel — no row of "car-gear" number buttons. Keys 1-8 still work.
   */
  private async navPick(phase: "course" | "distance"): Promise<number> {
    this.stage.setMenu({ 10: "CANCEL" });
    this.stage.setHotspots(phase === "course" ? this.compassHotspots() : this.distanceHotspots());
    const sel = await this.stage.waitMenu();
    return sel === 10 ? 0 : sel;
  }

  /** 8x8 tactical grid geometry + the Enterprise's plotted position on it. */
  private navGridGeom(): { gx0: number; gy0: number; size: number; cell: number; sx: number; sy: number } {
    const r = LAYOUT.message;
    const size = 162;
    const gx0 = r.x + 24;
    const gy0 = r.y + 36;
    const cell = size / 8;
    const s = this.s;
    const sx = gx0 + (s.sector.col - 0.5) * cell;
    const sy = gy0 + (s.sector.row - 0.5) * cell;
    return { gx0, gy0, size, cell, sx, sy };
  }

  /** Heading nodes as a fixed rosette centred on the grid — all 8 always visible. */
  private compassHotspots(): { x: number; y: number; r: number; slot: number }[] {
    const g = this.navGridGeom();
    const cx = g.gx0 + g.size / 2;
    const cy = g.gy0 + g.size / 2;
    const spread = g.size * 0.3;
    return Array.from({ length: 8 }, (_, i) => {
      const vec = COURSE_VECTORS[i]!;
      return { x: cx + vec[1] * spread, y: cy + vec[0] * spread, r: 14, slot: i + 1 };
    });
  }

  /** Distance chips in the readout column (set after a heading is chosen). */
  private distanceHotspots(): { x: number; y: number; r: number; slot: number }[] {
    const r = LAYOUT.message;
    const x0 = r.x + 262;
    const gap = 46;
    const y = r.y + r.h - 26;
    return Array.from({ length: 8 }, (_, i) => ({ x: x0 + i * gap, y, r: 16, slot: i + 1 }));
  }

  private async pickLabels(labels: string[]): Promise<number> {
    const slots: Record<number, string> = {};
    labels.forEach((l, i) => (slots[i + 1] = l));
    slots[10] = "CANCEL"; // every choice menu can be backed out of
    this.stage.setMenu(slots);
    const sel = await this.stage.waitMenu();
    return sel === 10 ? 0 : sel;
  }

  // ---- engine driving

  private act(events: GameEvent[]): void {
    this.consume(events);
    this.turnClock = 0;
  }

  private consume(events: GameEvent[]): void {
    for (const e of events) {
      const l = describe(e);
      if (l) this.push(l);
      if (e.type === "enterpriseHit" || e.type === "enterpriseHitByTorpedo") {
        this.flash = 0.3;
        this.stage.playSound("hit");
      }
    }
  }

  private push(l: LogLine): void {
    this.log.push(l);
    if (this.log.length > 9) this.log.shift();
  }

  // ---- rendering

  private frame(dt: number): void {
    const s = this.s;
    if (this.warpFx > 0) this.warpFx = Math.max(0, this.warpFx - dt);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);

    if (!this.game.isOver && this.game.timer) {
      this.turnClock += dt;
      if (this.turnClock >= this.game.timer.seconds) {
        this.turnClock = 0;
        this.consume(this.game.timerFired(this.game.timer.kind));
        if (this.game.isOver) this.stage.cancelMenu();
      }
    }

    const speed = this.warpFx > 0 ? 1.3 : 0.05;
    const v = LAYOUT.viewscreen;
    // photoreal cockpit frame: clipped to the band between the navbar and the panels (panels sit below it, no overlap)
    {
      const ctx = this.stage.ctx;
      ctx.fillStyle = "#02040a";
      ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, LAYOUT.header.h, DESIGN.w, LAYOUT.srs.y - LAYOUT.header.h);
      ctx.clip();
      // Full-width framing that shows the window AND the console desks below it
      // (dy lifts the image so the window sits just under the header and the
      // desks fill down to the panels).
      ctx.drawImage(this.images.bridge, 0, -142, DESIGN.w, DESIGN.h);
      ctx.restore();
    }
    // Viewscreen content (starfield + subject) — the ONLY thing the ZOOM control
    // magnifies, so the navbar and panels stay put. Clipped to the window.
    {
      const ctx = this.stage.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.rect(v.x, v.y, v.w, v.h);
      ctx.clip();
      if (this.stage.zoomFill) {
        const zx = v.x + v.w / 2;
        const zy = v.y + v.h / 2;
        ctx.translate(zx, zy);
        ctx.scale(1.45, 1.45);
        ctx.translate(-zx, -zy);
      }
      this.star.update(dt, speed);
      if (this.warpFx > 0) {
        this.star.drawWarp(ctx, v, performance.now() / 1000);
      } else {
        this.star.draw(ctx, v, speed);
        this.drawViewscreenSubject(s, v);
      }
      ctx.restore();
    }
    if (this.flash > 0) {
      this.stage.ctx.fillStyle = `rgba(255,120,120,${this.flash})`;
      this.stage.ctx.fillRect(v.x, v.y, v.w, v.h);
    }

    drawChrome(this.stage, "STAR TREK  ·  THE ROMULAN ENCROACHMENT");
    this.drawStatus(s);
    this.drawSrs(s);
    this.drawPanel(s);
  }

  private drawViewscreenSubject(s: GameState, v: { x: number; y: number; w: number; h: number }): void {
    const ctx = this.stage.ctx;
    if (s.docked) {
      drawContain(ctx, this.images.starbase, v.x + v.w / 2, v.y + v.h / 2, v.w * 0.42, v.h * 0.92);
      return;
    }
    if (s.enemiesHere > 0) {
      const n = Math.min(s.enemiesHere, 3);
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1);
        drawContain(ctx, this.images.warbird, v.x + v.w * (0.3 + 0.4 * t), v.y + v.h * (0.44 + (i % 2) * 0.12), v.w * 0.3, v.h * 0.46);
      }
      return;
    }
    if (s.sectors.some((row) => row?.includes("planet"))) {
      const planets = this.images.planets;
      const idx = (s.quadrant.row * 7 + s.quadrant.col * 3) % planets.length;
      const planet = planets[idx] ?? planets[0];
      if (planet) drawContain(ctx, planet, v.x + v.w * 0.7, v.y + v.h * 0.5, v.w * 0.42, v.h * 0.88);
    }
  }

  private drawStatus(s: GameState): void {
    const destroyed = s.enemiesTotal - s.enemiesLeft;
    const parts = [`SD ${s.stardate.toFixed(1)}`, `COND ${s.condition.toUpperCase()}`, `NRG ${Math.round(s.energy)}`, `SHL ${Math.round(s.shields)}`, `TRP ${s.torpedoes}`, `HOSTILES ${s.enemiesLeft}`, `GOAL ${destroyed}/${s.enemiesTotal} BY SD ${s.deadline.toFixed(0)}`];
    this.stage.text(24, 46, parts.join("    "), "#9fb3d9", "13px ui-monospace, monospace");
  }

  // ---- short range sensors with coordinates

  private drawSrs(s: GameState): void {
    const r = LAYOUT.srs;
    this.panelBox(r, "SHORT-RANGE SENSORS");
    const { ctx } = this.stage;
    const t = performance.now() / 1000;
    const TAU = Math.PI * 2;

    const cx = r.x + 122;
    const cy = r.y + 118;
    const R = 76;
    const G = R * 1.4;
    const cell = G / 8;
    const gx0 = cx - G / 2;
    const gy0 = cy - G / 2;

    // circular scope field + glowing rim
    const disc = ctx.createRadialGradient(cx, cy, 6, cx, cy, R);
    disc.addColorStop(0, "#0b2444");
    disc.addColorStop(1, "#050d18");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();

    // coordinate ticks around the dial (1-8)
    for (let i = 1; i <= 8; i++) {
      const gx = gx0 + (i - 0.5) * cell;
      const gy = gy0 + (i - 0.5) * cell;
      this.stage.text(gx, cy - R - 5, String(i), "#6fd0ff", "700 9px ui-monospace, monospace", "center");
      this.stage.text(gx, cy + R + 12, String(i), "#3f5f85", "8px ui-monospace, monospace", "center");
      this.stage.text(cx - R - 10, gy + 4, String(i), "#6fd0ff", "700 9px ui-monospace, monospace", "center");
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.clip();

    // faint square grid inside the dial
    ctx.strokeStyle = "rgba(90,200,255,0.08)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(gx0 + i * cell, gy0);
      ctx.lineTo(gx0 + i * cell, gy0 + G);
      ctx.moveTo(gx0, gy0 + i * cell);
      ctx.lineTo(gx0 + G, gy0 + i * cell);
      ctx.stroke();
    }
    // concentric rings + spokes
    for (const f of [0.4, 0.7, 1]) {
      ctx.strokeStyle = "rgba(120,200,255,0.2)";
      ctx.beginPath();
      ctx.arc(cx, cy, R * f, 0, TAU);
      ctx.stroke();
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      ctx.strokeStyle = "rgba(120,200,255,0.1)";
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.stroke();
    }
    // rotating sweep
    const sweep = (t * 0.8) % TAU;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, sweep - 0.5, sweep);
    ctx.closePath();
    const wedge = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    wedge.addColorStop(0, "rgba(110,220,255,0.16)");
    wedge.addColorStop(1, "rgba(110,220,255,0)");
    ctx.fillStyle = wedge;
    ctx.fill();
    ctx.strokeStyle = "rgba(150,235,255,0.4)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
    ctx.stroke();

    // contacts with reticles (identity reads from shape + reticle)
    const reticle = (x: number, y: number, sz: number, col: string): void => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      const c = sz * 0.45;
      const corners: ReadonlyArray<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sy] of corners) {
        ctx.beginPath();
        ctx.moveTo(x + sx * sz - sx * c, y + sy * sz);
        ctx.lineTo(x + sx * sz, y + sy * sz);
        ctx.lineTo(x + sx * sz, y + sy * sz - sy * c);
        ctx.stroke();
      }
    };
    const map: Record<string, ObjectKind | undefined> = { ship: "enterprise", enemy: "enemy", starbase: "starbase", star: "star", planet: "planet" };
    for (let row = 1; row <= 8; row++) {
      for (let col = 1; col <= 8; col++) {
        const kind = map[s.sectors[row - 1]?.[col - 1] ?? ""];
        if (!kind) continue;
        const x = gx0 + (col - 0.5) * cell;
        const y = gy0 + (row - 0.5) * cell;
        if (kind === "enemy") reticle(x, y, cell * 0.5, "#ff7b7b");
        else if (kind === "starbase") reticle(x, y, cell * 0.5, "#ffcc66");
        else if (kind === "enterprise") {
          ctx.strokeStyle = "rgba(120,220,255,0.8)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x, y, cell * 0.5, 0, TAU);
          ctx.stroke();
        } else reticle(x, y, cell * 0.5, "rgba(120,220,160,0.7)");
        drawObject(ctx, x, y, cell * 0.4, kind);
      }
    }
    ctx.restore();

    // right-hand scan readout box
    const bx = r.x + r.w - 134;
    const bw = 126;
    const by = r.y + 40;
    const bh = r.y + r.h - 12 - by;
    ctx.fillStyle = "#0c1526";
    roundRect(ctx, bx, by, bw, bh, 7);
    ctx.fill();
    ctx.strokeStyle = "#1d2d49";
    ctx.lineWidth = 1;
    roundRect(ctx, bx, by, bw, bh, 7);
    ctx.stroke();
    this.stage.text(bx + 10, by + 18, `SECTOR ${s.sector.col},${s.sector.row}`, "#6fd0ff", "700 11px ui-monospace, monospace", "left");
    this.stage.text(bx + 10, by + 32, "// LOCAL SCAN ACTIVE", "#4a6a90", "8px ui-monospace, monospace", "left");
    const lines: [string, string][] = [
      ["RANGE", "5,000 KM"],
      ["RESOLUTION", "HIGH"],
      ["FREQ", "S-BAND 4"],
      ["CLASS", quadrantName(s.quadrant.row, s.quadrant.col).trim()],
      ["HOSTILES", String(s.enemiesHere)],
    ];
    let ly = by + 54;
    for (const [k, v] of lines) {
      this.stage.text(bx + 10, ly, k, "#55617d", "8px ui-monospace, monospace", "left");
      this.stage.text(bx + bw - 10, ly, v, k === "HOSTILES" && s.enemiesHere > 0 ? "#ff7b7b" : "#cdd9f2", "700 9px ui-monospace, monospace", "right");
      ly += 18;
    }
  }

  // ---- the main command panel (changes per command)

  private drawPanel(s: GameState): void {
    switch (this.panel.kind) {
      case "nav":
        this.drawNav(s, this.panel);
        break;
      case "shields":
        this.drawShields(s);
        break;
      case "damage":
        this.drawDamage(s);
        break;
      case "chart":
        this.drawChart(s, this.panel.scan);
        break;
      case "weapons":
        this.drawWeapons(this.panel.targets);
        break;
      default:
        this.drawLog();
    }
  }

  private panelBox(r: { x: number; y: number; w: number; h: number }, label: string): void {
    const { ctx } = this.stage;
    // gradient body
    const body = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    body.addColorStop(0, "#111d34");
    body.addColorStop(0.5, "#0b1526");
    body.addColorStop(1, "#070f1e");
    ctx.fillStyle = body;
    roundRect(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fill();

    // texture + bevel, clipped to the panel
    ctx.save();
    roundRect(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.clip();
    ctx.fillStyle = "rgba(130,185,255,0.022)";
    for (let y = r.y + 3; y < r.y + r.h; y += 3) ctx.fillRect(r.x, y, r.w, 1);
    const topHi = ctx.createLinearGradient(r.x, r.y, r.x, r.y + 44);
    topHi.addColorStop(0, "rgba(150,195,255,0.10)");
    topHi.addColorStop(1, "rgba(150,195,255,0)");
    ctx.fillStyle = topHi;
    ctx.fillRect(r.x, r.y, r.w, 44);
    const botSh = ctx.createLinearGradient(r.x, r.y + r.h - 46, r.x, r.y + r.h);
    botSh.addColorStop(0, "rgba(0,0,0,0)");
    botSh.addColorStop(1, "rgba(0,0,0,0.32)");
    ctx.fillStyle = botSh;
    ctx.fillRect(r.x, r.y + r.h - 46, r.w, 46);
    ctx.restore();

    // glowing border
    ctx.save();
    ctx.shadowColor = "rgba(90,160,255,0.3)";
    ctx.shadowBlur = 8;
    ctx.strokeStyle = "#2a3c5e";
    ctx.lineWidth = 1.5;
    roundRect(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.stroke();
    ctx.restore();

    // label pill with gradient + glow
    const pw = 16 + label.length * 7.4;
    const pill = ctx.createLinearGradient(r.x + 10, r.y + 8, r.x + 10, r.y + 26);
    pill.addColorStop(0, "#c891e2");
    pill.addColorStop(1, "#9a63c0");
    ctx.save();
    ctx.shadowColor = "rgba(176,123,208,0.55)";
    ctx.shadowBlur = 7;
    ctx.fillStyle = pill;
    roundRect(ctx, r.x + 10, r.y + 8, pw, 18, 8);
    ctx.fill();
    ctx.restore();
    this.stage.text(r.x + 18, r.y + 21, label, "#180f22", "700 11px ui-monospace, monospace");
  }

  private drawLog(): void {
    const r = LAYOUT.message;
    this.panelBox(r, "BRIDGE COMMS");
    const { ctx } = this.stage;
    this.stage.text(r.x + 150, r.y + 21, "// MISSION BRIEFING LOG", "#6f80a6", "10px ui-monospace, monospace", "left");
    const speakerColor = (name: string): string => {
      const n = name.toUpperCase();
      if (n.startsWith("DATA")) return "#8ad28a";
      if (n.startsWith("RIKER")) return "#ffcc66";
      if (n.startsWith("LAFORGE") || n.startsWith("LA FORGE")) return "#d08fd0";
      if (n.startsWith("WORF") || n.startsWith("TACTICAL")) return "#ff7b7b";
      if (n.startsWith("HELM")) return "#6fa8ff";
      if (n.startsWith("SHIELD")) return "#6fd0ff";
      if (n.startsWith("ENGINE")) return "#ff9f43";
      if (n.startsWith("CRUSHER")) return "#8ad2c0";
      if (n.startsWith("TROI")) return "#c0a8ff";
      if (n.startsWith("COMPUTER")) return "#8fd0ff";
      return "#9fb3d9";
    };
    const t = performance.now() / 1000;
    const x = r.x + 16;
    const w = r.w - 32;
    let y = r.y + 40;
    const entries = this.log.slice(-5);
    entries.forEach((l, ei) => {
      const idx = l.text.indexOf(": ");
      const speaker = idx > 0 ? l.text.slice(0, idx) : "COMPUTER";
      const msg = idx > 0 ? l.text.slice(idx + 2) : l.text;
      const col = speaker ? speakerColor(speaker) : l.color;
      const wrapped = wrap(msg, 80);
      const ch = 26 + wrapped.length * 20 + 12;
      if (y + ch > r.y + r.h - 8) return;
      // card
      ctx.fillStyle = "#0b1626";
      roundRect(ctx, x, y, w, ch, 8);
      ctx.fill();
      ctx.strokeStyle = "rgba(90,160,255,0.12)";
      ctx.lineWidth = 1;
      roundRect(ctx, x, y, w, ch, 8);
      ctx.stroke();
      // colored left accent bar
      ctx.fillStyle = col;
      roundRect(ctx, x, y, 5, ch, 3);
      ctx.fill();
      // speaker pill
      const label = `${speaker.toUpperCase()}`;
      const pw = 20 + label.length * 7.6;
      ctx.fillStyle = col;
      roundRect(ctx, x + 14, y + 8, pw, 18, 9);
      ctx.fill();
      this.stage.text(x + 24, y + 21, label, "#0b1420", "700 11px ui-monospace, monospace", "left");
      // right-side waveform + timestamp (comms telemetry feel)
      const wfX = x + w - 150;
      const bars = 18;
      for (let i = 0; i < bars; i++) {
        const h = 3 + (Math.sin(t * 3 + ei + i * 0.6) * 0.5 + 0.5) * 12;
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(wfX + i * 5, y + 17 - h / 2, 2.5, h);
      }
      ctx.globalAlpha = 1;
      this.stage.text(x + w - 14, y + 21, `SD ${(this.s.stardate - (entries.length - 1 - ei) * 0.1).toFixed(1)}`, "#55617d", "9px ui-monospace, monospace", "right");
      // message text
      let ty = y + 44;
      for (const line of wrapped) {
        this.stage.text(x + 16, ty, line, "#dbe6ff", "14px ui-monospace, monospace", "left");
        ty += 20;
      }
      y += ch + 8;
    });
  }

  /** Navigation: an 8x8 tactical sensor grid with the Enterprise and a plotted course vector. */
  private drawNav(s: GameState, p: Extract<Panel, { kind: "nav" }>): void {
    const r = LAYOUT.message;
    this.panelBox(r, p.mode === "torpedo" ? "TORPEDO TARGETING" : "NAVIGATION");
    const { ctx } = this.stage;
    this.stage.text(r.x + 150, r.y + 21, `// TACTICAL SENSOR GRID — SECTOR ${s.quadrant.col},${s.quadrant.row}`, "#6f80a6", "10px ui-monospace, monospace", "left");

    const g = this.navGridGeom();
    // grid field
    ctx.fillStyle = "#07101f";
    roundRect(ctx, g.gx0 - 4, g.gy0 - 4, g.size + 8, g.size + 8, 6);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.gx0, g.gy0, g.size, g.size);
    ctx.clip();
    ctx.strokeStyle = "rgba(90,160,255,0.14)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(g.gx0 + i * g.cell, g.gy0);
      ctx.lineTo(g.gx0 + i * g.cell, g.gy0 + g.size);
      ctx.moveTo(g.gx0, g.gy0 + i * g.cell);
      ctx.lineTo(g.gx0 + g.size, g.gy0 + i * g.cell);
      ctx.stroke();
    }
    // contacts from the short-range picture
    const map: Record<string, ObjectKind | undefined> = { ship: "enterprise", enemy: "enemy", starbase: "starbase", star: "star", planet: "planet" };
    for (let row = 1; row <= 8; row++) {
      for (let col = 1; col <= 8; col++) {
        const kind = map[s.sectors[row - 1]?.[col - 1] ?? ""];
        if (!kind || kind === "enterprise") continue;
        drawObject(ctx, g.gx0 + (col - 0.5) * g.cell, g.gy0 + (row - 0.5) * g.cell, g.cell * 0.34, kind);
      }
    }
    // plotted heading vector (distance phase) or heading nodes (course phase)
    if (p.course !== null) {
      const vec = COURSE_VECTORS[p.course - 1]!;
      const len = g.size;
      const hx = g.gx0 + g.size / 2;
      const hy = g.gy0 + g.size / 2;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + vec[1] * len, hy + vec[0] * len);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // heading nodes (course phase) — drawn after clip so they can sit on the edge
    if (p.course === null) {
      const hubX = g.gx0 + g.size / 2;
      const hubY = g.gy0 + g.size / 2;
      const nodes = this.compassHotspots();
      nodes.forEach((n, i) => {
        ctx.strokeStyle = "#3a4d74";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(hubX, hubY);
        ctx.lineTo(n.x, n.y);
        ctx.stroke();
        ctx.fillStyle = "#16233f";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#2f4a70";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.stroke();
        this.stage.text(n.x, n.y + 5, String(i + 1), CYAN, "700 13px ui-monospace, monospace", "center");
      });
    }
    // Enterprise at the centre of the compass so headings radiate around it
    drawObject(ctx, g.gx0 + g.size / 2, g.gy0 + g.size / 2, g.cell * 0.6, "enterprise");

    // readouts column
    const rx = r.x + 262;
    let ry = r.y + 46;
    const line = (label: string, val: string, color = WHITE): void => {
      this.stage.text(rx, ry, label, MUTED, "11px ui-monospace, monospace");
      this.stage.text(rx + 300, ry, val, color, "700 14px ui-monospace, monospace", "right");
      ry += 22;
    };
    line(p.mode === "torpedo" ? "TORPEDO COURSE" : "HEADING VECTOR", p.course ? String(p.course) : "— —", p.course ? GOLD : MUTED);
    if (p.mode !== "torpedo") line("RANGE / SCALE", p.unit, CYAN);
    line("STARDATE", s.stardate.toFixed(1));
    line("MISSION DEADLINE", s.deadline.toFixed(1), "#ffcc66");
    line("CURRENT POSITION", `Q ${s.quadrant.col},${s.quadrant.row} · S ${s.sector.col},${s.sector.row}`, CYAN);

    // active control
    this.stage.text(rx, r.y + r.h - 52, p.prompt, GOLD, "600 13px ui-monospace, monospace");
    if (p.course !== null && p.mode !== "torpedo") {
      const chips = this.distanceHotspots();
      chips.forEach((c, i) => {
        ctx.fillStyle = "#16233f";
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#2f4a70";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.stroke();
        this.stage.text(c.x, c.y + 5, String(i + 1), CYAN, "700 13px ui-monospace, monospace", "center");
      });
    }
    this.stage.text(g.gx0 + g.size / 2, r.y + r.h - 8, p.course === null ? "TAP A HEADING · 1-8" : "TAP A DISTANCE · 1-8", MUTED, "10px ui-monospace, monospace", "center");
  }

  /** Fixed positions of the two shield control knobs (shared by input + draw). */
  private shieldKnobs(): { lower: { x: number; y: number; r: number }; raise: { x: number; y: number; r: number } } {
    const r = LAYOUT.message;
    const y = r.y + r.h - 54;
    return {
      lower: { x: r.x + r.w - 228, y, r: 28 },
      raise: { x: r.x + r.w - 120, y, r: 28 },
    };
  }

  private drawShields(s: GameState): void {
    const r = LAYOUT.message;
    this.panelBox(r, "SHIELD & ENERGY CONTROL");
    const { ctx } = this.stage;
    this.stage.text(r.x + 232, r.y + 21, "// POWER DISTRIBUTION MATRIX", "#6f80a6", "10px ui-monospace, monospace", "left");

    const cy = r.y + r.h / 2 + 12;
    const gauge = (cx: number, rad: number, frac: number, label: string, val: string, col: string): void => {
      ctx.lineCap = "round";
      ctx.lineWidth = 11;
      ctx.strokeStyle = "#13203a";
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0.75 * Math.PI, 0.75 * Math.PI + 1.5 * Math.PI);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0.75 * Math.PI, 0.75 * Math.PI + 1.5 * Math.PI * Math.max(0, Math.min(1, frac)));
      ctx.stroke();
      ctx.lineCap = "butt";
      this.stage.text(cx, cy + 2, val, WHITE, "700 22px ui-monospace, monospace", "center");
      this.stage.text(cx, cy + 26, label, MUTED, "10px ui-monospace, monospace", "center");
    };

    gauge(r.x + 140, 64, s.shields / MAX_ENERGY, "SHIELD MATRIX", String(Math.round(s.shields)), "#6fa8ff");
    gauge(r.x + 320, 64, s.energy / MAX_ENERGY, "RESERVE ENERGY", String(Math.round(s.energy)), "#ffcc66");

    // ---- manual control cluster: shield-level bar + two adjust knobs ----
    const total = s.shields + s.energy;
    const pct = total > 0 ? s.shields / total : 0;
    const barX = r.x + r.w - 252;
    const barW = r.w - (barX - r.x) - 24;
    const barY = r.y + 52;
    this.stage.text(barX, barY - 8, "SHIELD LEVEL", "#8291b4", "10px ui-monospace, monospace", "left");
    this.stage.text(barX + barW, barY - 8, `${Math.round(pct * 100)}%`, "#6fa8ff", "700 12px ui-monospace, monospace", "right");
    ctx.fillStyle = "#07101f";
    roundRect(ctx, barX, barY, barW, 16, 5);
    ctx.fill();
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, "#2f6fb0");
    grad.addColorStop(1, "#6fd0ff");
    ctx.fillStyle = grad;
    roundRect(ctx, barX, barY, Math.max(4, barW * pct), 16, 5);
    ctx.fill();

    const k = this.shieldKnobs();
    const knob = (c: { x: number; y: number; r: number }, glyph: string, col: string, caption: string): void => {
      const kg = ctx.createRadialGradient(c.x - 6, c.y - 8, 3, c.x, c.y, c.r);
      kg.addColorStop(0, "#1a2c48");
      kg.addColorStop(1, "#0c1626");
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.stroke();
      this.stage.text(c.x, c.y + 9, glyph, col, "800 26px ui-monospace, monospace", "center");
      this.stage.text(c.x, c.y + c.r + 16, caption, MUTED, "9px ui-monospace, monospace", "center");
    };
    knob(k.lower, "–", "#ff9a7b", "LOWER  [1]");
    knob(k.raise, "+", "#6fd38a", "RAISE  [2]");
    this.stage.text((k.lower.x + k.raise.x) / 2, barY + 44, "TAP A KNOB OR PRESS 1 / 2", "#55617d", "9px ui-monospace, monospace", "center");
  }

  /** A healthy, non-essential system whose power can be diverted to the reserve. */
  private divertableSystem(): SystemId | null {
    const d = this.s.damage;
    if (d[System.DamageControl - 1]! < 0) return null;
    const order: SystemId[] = [System.LongRangeSensors, System.LibraryComputer, System.ShortRangeSensors, System.WarpEngines, System.PhaserControl];
    for (const sys of order) if (d[sys - 1]! >= 0) return sys;
    return null;
  }

  /** The most-damaged system (most negative repair state), or null if all nominal. */
  private mostDamagedSystem(): SystemId | null {
    let worst: SystemId | null = null;
    let min = 0;
    for (let i = 0; i < 8; i++) {
      const v = this.s.damage[i] ?? 0;
      if (v < min) {
        min = v;
        worst = (i + 1) as SystemId;
      }
    }
    return worst;
  }

  /** Fixed positions of the DIVERT / BOOST action buttons (shared by input + draw). */
  private damageButtons(): { divert: { x: number; y: number; r: number }; boost: { x: number; y: number; r: number } } {
    const r = LAYOUT.message;
    const y = r.y + 76;
    return {
      divert: { x: r.x + 74, y, r: 23 },
      boost: { x: r.x + 250, y, r: 23 },
    };
  }

  private drawDamage(s: GameState): void {
    const r = LAYOUT.message;
    this.panelBox(r, "ENGINEERING — DAMAGE CONTROL");
    const { ctx } = this.stage;
    this.stage.text(r.x + 268, r.y + 21, "// SUB-SPACE ENERGY DISTRIBUTION", "#6f80a6", "10px ui-monospace, monospace", "left");

    const leftX = r.x + 16;
    const leftW = 452;
    const rightX = r.x + 496;
    const rightW = r.x + r.w - 16 - rightX;

    // POWER ROUTING CONTROL — two live action buttons (clickable + keys 1/2)
    this.stage.text(leftX, r.y + 40, "POWER ROUTING CONTROL", "#ff9f43", "700 10px ui-monospace, monospace", "left");
    const btns = this.damageButtons();
    const actionBtn = (c: { x: number; y: number; r: number }, glyph: string, title: string, sub: string, col: string): void => {
      const kg = ctx.createRadialGradient(c.x - 6, c.y - 8, 3, c.x, c.y, c.r);
      kg.addColorStop(0, "#1a2c48");
      kg.addColorStop(1, "#0c1626");
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.stroke();
      this.stage.text(c.x, c.y + 7, glyph, col, "800 18px ui-monospace, monospace", "center");
      this.stage.text(c.x + c.r + 10, c.y - 2, title, col, "700 12px ui-monospace, monospace", "left");
      this.stage.text(c.x + c.r + 10, c.y + 13, sub, MUTED, "9px ui-monospace, monospace", "left");
    };
    actionBtn(btns.divert, "→", "DIVERT [1]", "+250 NRG", "#6fd38a");
    actionBtn(btns.boost, "←", "BOOST [2]", "repair −500", "#ffb07b");

    // SUBSYSTEM ALLOCATION
    this.stage.text(leftX, r.y + 108, "SUBSYSTEM ALLOCATION", "#ff9f43", "700 10px ui-monospace, monospace", "left");
    const names = ["SHIELDS", "L.R. SENSORS", "DAMAGE CONTROL", "PHOTON TORPEDO", "WARP DRIVE", "S.R. SENSORS", "COMPUTER CORE", "PHASERS"];
    const top = r.y + 116;
    const rowH = (r.y + r.h - 8 - top) / 4;
    const colW = (leftW - 20) / 2;
    for (let i = 0; i < 8; i++) {
      const col = i < 4 ? 0 : 1;
      const row = i % 4;
      const cx = leftX + col * (colW + 20);
      const cy = top + row * rowH + rowH / 2;
      const dmg = s.damage[i] ?? 0;
      const ok = dmg >= 0;
      const hot = names[i] === "WARP DRIVE";
      ctx.fillStyle = ok ? "#4f9fd6" : "#ff7b7b";
      ctx.fillRect(cx, cy - 9, 5, 18);
      ctx.fillStyle = hot ? "#2a2410" : "#0e1b30";
      roundRect(ctx, cx + 10, cy - 11, colW - 74, 22, 5);
      ctx.fill();
      if (hot) {
        ctx.strokeStyle = "#ffcc66";
        ctx.lineWidth = 1.3;
        roundRect(ctx, cx + 10, cy - 11, colW - 74, 22, 5);
        ctx.stroke();
      }
      this.stage.text(cx + 18, cy + 4, names[i] ?? "", ok ? (hot ? "#ffcc66" : "#cdd9f2") : "#ffb0b0", "10px ui-monospace, monospace", "left");
      const frac = ok ? 1 : Math.max(0.1, 1 + dmg / 10);
      const bbx = cx + colW - 96;
      const bbw = 54;
      ctx.fillStyle = "#07101f";
      roundRect(ctx, bbx, cy - 5, bbw, 10, 3);
      ctx.fill();
      ctx.fillStyle = ok ? "#4f9fd6" : "#ff7b7b";
      roundRect(ctx, bbx, cy - 5, Math.max(4, bbw * frac), 10, 3);
      ctx.fill();
      this.stage.text(cx + colW - 8, cy + 4, ok ? "ONLINE" : "DMG", ok ? "#6fd38a" : "#ff7b7b", "700 9px ui-monospace, monospace", "right");
    }

    // right column: STARDATE + energy readouts (compact)
    ctx.fillStyle = "#0c1526";
    roundRect(ctx, rightX, r.y + 40, rightW, 34, 8);
    ctx.fill();
    ctx.strokeStyle = "#1d2d49";
    ctx.lineWidth = 1;
    roundRect(ctx, rightX, r.y + 40, rightW, 34, 8);
    ctx.stroke();
    this.stage.text(rightX + 14, r.y + 56, "STARDATE", "#6fd0ff", "9px ui-monospace, monospace", "left");
    this.stage.text(rightX + rightW - 14, r.y + 66, s.stardate.toFixed(1), "#ffcc66", "700 20px ui-monospace, monospace", "right");

    const readouts: [string, number, string][] = [
      ["SHIELD MATRIX", s.shields, "#6fa8ff"],
      ["RESERVE ENERGY", s.energy, "#ffcc66"],
      ["ENERGY CONSUMED", Math.max(0, MAX_ENERGY - s.energy - s.shields), "#ff7b7b"],
    ];
    let ry = r.y + 82;
    const rh = (r.y + r.h - 8 - ry) / 3;
    for (const [label, val, col] of readouts) {
      const yy = ry + rh / 2;
      this.stage.text(rightX + 12, yy - 6, label, "#8291b4", "9px ui-monospace, monospace", "left");
      this.stage.text(rightX + 12, yy + 16, String(Math.round(val)), col, "700 20px ui-monospace, monospace", "left");
      const segs = 14;
      const mx = rightX + 120;
      const mw = rightW - 132;
      const filled = Math.round((Math.min(val, MAX_ENERGY) / MAX_ENERGY) * segs);
      for (let k = 0; k < segs; k++) {
        ctx.fillStyle = k < filled ? col : "#1b2740";
        ctx.fillRect(mx + k * (mw / segs), yy + 2, mw / segs - 2, 12);
      }
      ry += rh;
    }
  }

  private drawChart(s: GameState, scan: (number | null)[][]): void {
    const r = LAYOUT.message;
    this.panelBox(r, "LONG-RANGE SENSORS");
    const { ctx } = this.stage;
    const t = performance.now() / 1000;
    const TAU = Math.PI * 2;

    this.stage.text(r.x + 172, r.y + 21, `STARFLEET SENSOR ARRAY // ${quadrantName(s.quadrant.row, s.quadrant.col).trim().toUpperCase()}`, "#6f80a6", "10px ui-monospace, monospace", "left");

    // geometry: left analysis rail | centre scope | right contacts rail
    const railL = { x: r.x + 14, w: 146 };
    const railR = { x: r.x + r.w - 170, w: 156 };
    const scopeCx = (railL.x + railL.w + railR.x) / 2;
    const scopeCy = r.y + 46 + (r.h - 66) / 2;
    const maxR = Math.min((railR.x - (railL.x + railL.w)) / 2 - 10, (r.h - 70) / 2 - 2);

    // scope disc
    const disc = ctx.createRadialGradient(scopeCx, scopeCy, 4, scopeCx, scopeCy, maxR);
    disc.addColorStop(0, "#0a1a2c");
    disc.addColorStop(1, "#050b14");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(scopeCx, scopeCy, maxR, 0, TAU);
    ctx.fill();

    // range rings + spokes
    for (const f of [0.4, 0.7, 1]) {
      ctx.strokeStyle = "rgba(120,180,255,0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(scopeCx, scopeCy, maxR * f, 0, TAU);
      ctx.stroke();
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      ctx.strokeStyle = "rgba(120,180,255,0.09)";
      ctx.beginPath();
      ctx.moveTo(scopeCx, scopeCy);
      ctx.lineTo(scopeCx + Math.cos(a) * maxR, scopeCy + Math.sin(a) * maxR);
      ctx.stroke();
    }

    // rotating sweep wedge + leading line
    const sweep = (t * 0.7) % TAU;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(scopeCx, scopeCy);
    ctx.arc(scopeCx, scopeCy, maxR, sweep - 0.5, sweep);
    ctx.closePath();
    const wedge = ctx.createRadialGradient(scopeCx, scopeCy, 0, scopeCx, scopeCy, maxR);
    wedge.addColorStop(0, "rgba(130,225,255,0.16)");
    wedge.addColorStop(1, "rgba(130,225,255,0)");
    ctx.fillStyle = wedge;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(150,235,255,0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(scopeCx, scopeCy);
    ctx.lineTo(scopeCx + Math.cos(sweep) * maxR, scopeCy + Math.sin(sweep) * maxR);
    ctx.stroke();

    const bearingName = (dx: number, dy: number): string => {
      if (dx === 0 && dy === 0) return "LOCAL";
      const names: Record<string, string> = { "0,-1": "N", "1,-1": "NE", "1,0": "E", "1,1": "SE", "0,1": "S", "-1,1": "SW", "-1,0": "W", "-1,-1": "NW" };
      return names[`${dx},${dy}`] ?? "";
    };
    const rand = (seed: number): number => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };

    const contacts: { label: string; sub: string; tab: string }[] = [];

    // plot contacts (clipped to the disc)
    ctx.save();
    ctx.beginPath();
    ctx.arc(scopeCx, scopeCy, maxR, 0, TAU);
    ctx.clip();
    for (let rr = 0; rr < 3; rr++) {
      for (let cc = 0; cc < 3; cc++) {
        const v = scan[rr]?.[cc];
        if (v == null) continue;
        const e = Math.floor(v / 100) % 10;
        const b = Math.floor(v / 10) % 10;
        const st = v % 10;
        const dx = cc - 1;
        const dy = rr - 1;
        const ring = dx === 0 && dy === 0 ? 0 : maxR * 0.68;
        const len = Math.hypot(dx, dy) || 1;
        const px = scopeCx + (dx / len) * ring;
        const py = scopeCy + (dy / len) * ring;
        const absRow = s.quadrant.row + dy;
        const absCol = s.quadrant.col + dx;

        const place = (idx: number, kind: ObjectKind, big: boolean): void => {
          const seed = absRow * 97 + absCol * 31 + idx * 13 + (kind === "enemy" ? 5 : kind === "starbase" ? 2 : 0);
          const gx = px + (rand(seed) - 0.5) * 34;
          const gy = py + (rand(seed + 0.5) - 0.5) * 30;
          if (kind === "enemy") {
            ctx.strokeStyle = "#ff7b7b";
            ctx.lineWidth = 1.2;
            ctx.strokeRect(gx - 8, gy - 8, 16, 16);
          }
          drawObject(ctx, gx, gy, big ? 11 : 8, kind);
        };
        let idx = 0;
        for (let i = 0; i < st; i++) place(idx++, "star", false);
        for (let i = 0; i < b; i++) place(idx++, "starbase", true);
        for (let i = 0; i < e; i++) place(idx++, "enemy", true);

        if ((e > 0 || b > 0) && !(dx === 0 && dy === 0)) {
          this.stage.text(px, py + 26, quadrantName(absRow, absCol).trim(), "#aebbd6", "9px ui-monospace, monospace", "center");
        }
        const bn = bearingName(dx, dy);
        if (e > 0) contacts.push({ label: `ROMULAN WARBIRD x${e}`, sub: `BEARING ${bn} - ${quadrantName(absRow, absCol).trim()}`, tab: "#ff7b7b" });
        if (b > 0) contacts.push({ label: `STARBASE x${b}`, sub: `BEARING ${bn} - SAFE HARBOUR`, tab: "#ffcc66" });
      }
    }
    ctx.restore();

    // centre ship marker
    ctx.save();
    ctx.shadowColor = "rgba(143,208,255,0.8)";
    ctx.shadowBlur = 8;
    drawObject(ctx, scopeCx, scopeCy, 13, "enterprise");
    ctx.restore();
    this.stage.text(scopeCx, scopeCy - maxR - 5, "DEEP SPACE LONG SCAN", "#5f78a0", "9px ui-monospace, monospace", "center");

    // left analysis rail (animated flavour)
    const mini = (y: number, h: number, label: string, kind: "bars" | "wave"): void => {
      ctx.fillStyle = "#0c1526";
      roundRect(ctx, railL.x, y, railL.w, h, 6);
      ctx.fill();
      ctx.strokeStyle = "#1d2d49";
      ctx.lineWidth = 1;
      roundRect(ctx, railL.x, y, railL.w, h, 6);
      ctx.stroke();
      this.stage.text(railL.x + 8, y + 13, label, "#6f80a6", "8px ui-monospace, monospace", "left");
      const gy0 = y + 18;
      const gh = h - 26;
      const gw = railL.w - 16;
      const gx0 = railL.x + 8;
      if (kind === "bars") {
        const n = 14;
        for (let i = 0; i < n; i++) {
          const val = (Math.sin(t * 2.2 + i * 0.7) * 0.5 + 0.5) * gh;
          ctx.fillStyle = i % 3 === 0 ? "#ff9f43" : "#4f9fd6";
          ctx.fillRect(gx0 + (i / n) * gw, gy0 + gh - val, gw / n - 2, val);
        }
      } else {
        ctx.strokeStyle = "#5fd0ff";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const xx = gx0 + (i / 40) * gw;
          const yy = gy0 + gh / 2 + Math.sin(t * 3 + i * 0.5) * (gh / 2.6) * Math.sin(i * 0.3);
          if (i === 0) ctx.moveTo(xx, yy);
          else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      }
    };
    let ly = r.y + 44;
    mini(ly, 52, "TACTICAL RESOLUTION", "bars");
    ly += 58;
    mini(ly, 52, "ENERGY SPECTRUM", "bars");
    ly += 58;
    mini(ly, 52, "RESONANCE CASCADE", "wave");

    // right contacts rail
    ctx.fillStyle = "#0c1526";
    roundRect(ctx, railR.x, r.y + 44, railR.w, r.h - 58, 6);
    ctx.fill();
    ctx.strokeStyle = "#1d2d49";
    ctx.lineWidth = 1;
    roundRect(ctx, railR.x, r.y + 44, railR.w, r.h - 58, 6);
    ctx.stroke();
    this.stage.text(railR.x + 10, r.y + 60, "TARGETING / CONTACTS", "#ff9f43", "700 10px ui-monospace, monospace", "left");
    let cyl = r.y + 80;
    if (contacts.length === 0) {
      this.stage.text(railR.x + 10, cyl, "NO HOSTILE CONTACTS", "#6f80a6", "10px ui-monospace, monospace", "left");
    } else {
      for (const c of contacts.slice(0, 6)) {
        ctx.fillStyle = c.tab;
        ctx.fillRect(railR.x + 8, cyl - 9, 4, 24);
        this.stage.text(railR.x + 18, cyl, c.label, WHITE, "700 10px ui-monospace, monospace", "left");
        this.stage.text(railR.x + 18, cyl + 13, c.sub, "#8291b4", "9px ui-monospace, monospace", "left");
        cyl += 34;
      }
    }

    const alertCol = s.condition === "red" ? "#ff5a5a" : s.condition === "yellow" ? "#ffcc66" : "#6fd38a";
    ctx.fillStyle = alertCol;
    roundRect(ctx, railR.x + 8, r.y + r.h - 40, railR.w - 16, 20, 5);
    ctx.fill();
    this.stage.text(railR.x + railR.w / 2, r.y + r.h - 26, `ALERT: ${s.condition.toUpperCase()}`, "#14202c", "700 10px ui-monospace, monospace", "center");
  }

  private drawWeapons(targets: number): void {
    const r = LAYOUT.message;
    this.panelBox(r, "TACTICAL OVERVIEW");
    const { ctx } = this.stage;
    const s = this.s;
    this.stage.text(r.x + 240, r.y + 21, "// WEAPONS & THREAT STATUS", "#6f80a6", "10px ui-monospace, monospace", "left");

    // left: threat / weapons readouts
    const x = r.x + 24;
    let y = r.y + 54;
    const row = (label: string, val: string, col: string): void => {
      this.stage.text(x, y, label, MUTED, "12px ui-monospace, monospace");
      this.stage.text(x + 230, y, val, col, "700 15px ui-monospace, monospace");
      y += 30;
    };
    row("HOSTILES IN QUADRANT", String(targets), targets > 0 ? "#ff7b7b" : "#6fd38a");
    row("PHASER BANKS (ENERGY)", String(this.game.phaserUnits() * 200), "#6fa8ff");
    row("PHOTON TORPEDOES", String(s.torpedoes), "#ffcc66");
    row("SHIELD MATRIX", String(Math.round(s.shields)), "#6fa8ff");
    row("ALERT CONDITION", s.condition.toUpperCase(), s.condition === "red" ? "#ff5a5a" : s.condition === "yellow" ? "#ffcc66" : "#6fd38a");

    // right: a simple threat reticle gauge
    const gx = r.x + r.w - 150;
    const gy = r.y + r.h / 2 + 4;
    ctx.strokeStyle = targets > 0 ? "#ff7b7b" : "#30425f";
    ctx.lineWidth = 2;
    for (const rad of [26, 46, 66]) {
      ctx.beginPath();
      ctx.arc(gx, gy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(gx - 72, gy);
    ctx.lineTo(gx + 72, gy);
    ctx.moveTo(gx, gy - 72);
    ctx.lineTo(gx, gy + 72);
    ctx.stroke();
    this.stage.text(gx, gy + 92, targets > 0 ? "TARGETS LOCKED" : "NO TARGETS", targets > 0 ? "#ff7b7b" : "#6fd38a", "700 12px ui-monospace, monospace", "center");

    this.stage.text(x, r.y + r.h - 16, "// TARGETING COMPUTER ONLINE  ·  SELECT A WEAPON BELOW", GOLD, "600 12px ui-monospace, monospace");
  }
}

function describe(e: GameEvent): LogLine | null {
  const C = { info: "#cfe0ff", good: "#8ad28a", warn: "#ffcc66", alert: "#ff7b7b" };
  switch (e.type) {
    case "enteredQuadrant":
      return { text: `HELM: Entering ${e.quadrant.trim()}.`, color: C.info };
    case "enemiesDetected":
      return { text: `WORF: ${e.count} Romulan warbird${e.count === 1 ? "" : "s"} in this quadrant!`, color: C.alert };
    case "warpEngaged":
      return { text: e.impulse ? "HELM: Impulse engaged." : `HELM: Warp ${e.velocity} engaged.`, color: C.info };
    case "phaserHit":
      return { text: `WORF: Phaser hit (${e.sector.col},${e.sector.row}) — enemy at ${e.remaining}.`, color: C.good };
    case "phasersOutOfRange":
      return { text: "WORF: Target out of phaser range.", color: C.warn };
    case "enemyDestroyed":
      return { text: `WORF: Warbird destroyed!${e.quadrantSecured ? " Quadrant secured." : ""}`, color: C.good };
    case "torpedoLaunched":
      return { text: "WORF: Torpedo away.", color: C.info };
    case "torpedoMissed":
      return { text: e.enemy ? "WORF: Enemy torpedo missed." : "WORF: Torpedo missed.", color: C.warn };
    case "enterpriseHit":
      return { text: `TACTICAL: We're hit! ${e.damage} damage.`, color: C.alert };
    case "enterpriseHitByTorpedo":
      return { text: `TACTICAL: Torpedo impact! ${e.damage} damage.`, color: C.alert };
    case "shieldsStatus":
      return { text: `SHIELDS: ${e.percent}%.`, color: e.percent < 30 ? C.warn : C.info };
    case "docked":
      return { text: `COMPUTER: Docked at starbase ${e.number}. Resupplying.`, color: C.good };
    case "systemDamaged":
      return { text: `ENGINEERING: ${SYSTEMS[e.system - 1]} damaged.`, color: C.warn };
    case "systemRepaired":
      return { text: `LaFORGE: ${SYSTEMS[e.system - 1]} back online.`, color: C.good };
    case "navigationBlocked":
      return { text: `HELM: Course blocked by a ${e.obstacle}.`, color: C.warn };
    case "lowEnergy":
      return { text: e.critical ? "ENGINEERING: Energy critical!" : "ENGINEERING: Energy low.", color: e.critical ? C.alert : C.warn };
    case "deadlineNear":
      return { text: `COMPUTER: Only ${e.stardatesLeft} stardates remain.`, color: C.warn };
    default:
      return null;
  }
}

function wrap(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const words = text.split(" ");
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > max) {
      out.push(line);
      line = w;
    } else line = (line + " " + w).trim();
  }
  if (line) out.push(line);
  return out;
}
