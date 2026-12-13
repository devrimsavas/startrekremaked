import { Game, SYSTEMS, quadrantName, COURSE_VECTORS, MAX_ENERGY, ENERGY_UNIT } from "../game";
import type { GameEvent, GameState } from "../game";
import { drawChrome } from "../view/frame";
import { LAYOUT, roundRect, type Stage } from "../view/stage";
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
  1: "WARP",
  2: "IMPULSE",
  3: "PHASERS",
  4: "TORPEDO",
  5: "SHIELDS",
  6: "SCAN",
  7: "DOCK",
  8: "REPORT",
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
      case 1:
      case 2: {
        const mode = sel === 1 ? "warp" : "impulse";
        const unit = sel === 1 ? "QUADRANTS" : "SECTORS";
        const p: Panel = { kind: "nav", mode, course: null, prompt: "SELECT COURSE", unit };
        this.panel = p;
        const course = await this.pick(8);
        if (course === 0) return;
        p.course = course;
        p.prompt = `SELECT DISTANCE (${unit})`;
        const dist = await this.pick(8);
        if (dist === 0) return;
        this.stage.playSound("warp");
        if (mode === "warp") this.warpFx = 1.1;
        this.act(g.navigate(course, dist, mode === "warp" ? { kind: "warp", factor: 5 } : { kind: "impulse" }));
        break;
      }
      case 3: {
        const max = g.phaserUnits();
        if (max <= 0) {
          this.push({ text: "WORF: Phasers unavailable — insufficient energy.", color: "#ff7b7b" });
          break;
        }
        this.panel = { kind: "weapons", targets: this.s.enemiesHere };
        const pick = await this.pickLabels(["QUARTER", "HALF", "THREE-QTR", "FULL"]);
        if (pick === 0) return;
        const units = Math.max(1, Math.round((max * pick) / 4));
        this.stage.playSound("fire");
        this.flash = 0.25;
        this.act(g.firePhasers(units));
        break;
      }
      case 4: {
        const p: Panel = { kind: "nav", mode: "torpedo", course: null, prompt: "TORPEDO COURSE", unit: "" };
        this.panel = p;
        const course = await this.pick(8);
        if (course === 0) return;
        p.course = course;
        this.stage.playSound("fire");
        this.flash = 0.2;
        this.act(g.fireTorpedo(course, 0));
        break;
      }
      case 5: {
        this.panel = { kind: "shields" };
        const pick = await this.pickLabels(["DOWN", "QUARTER", "HALF", "FULL"]);
        if (pick === 0) return;
        const total = Math.round(this.s.shields + this.s.energy);
        this.act(g.setShields(Math.round((total * (pick - 1)) / 3)));
        break;
      }
      case 6: {
        this.panel = { kind: "chart", scan: g.longRangeScan() };
        this.stage.setMenu({ 1: "CLOSE" });
        await this.stage.waitMenu();
        break;
      }
      case 7:
        if (this.s.docked) this.act(g.repairAtStarbase());
        else this.push({ text: "COMPUTER: Move adjacent to a starbase to dock.", color: MUTED });
        break;
      case 8: {
        this.panel = { kind: "damage" };
        this.stage.setMenu({ 1: "CLOSE" });
        await this.stage.waitMenu();
        break;
      }
    }
  }

  /** Show a 1..n number menu and return the choice (0 if cancelled). */
  private async pick(n: number): Promise<number> {
    const slots: Record<number, string> = {};
    for (let i = 1; i <= n; i++) slots[i] = String(i);
    this.stage.setMenu(slots);
    return this.stage.waitMenu();
  }

  private async pickLabels(labels: string[]): Promise<number> {
    const slots: Record<number, string> = {};
    labels.forEach((l, i) => (slots[i + 1] = l));
    this.stage.setMenu(slots);
    return this.stage.waitMenu();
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
    this.star.update(dt, speed);
    this.star.draw(this.stage.ctx, v, speed);
    if (this.warpFx <= 0) this.drawViewscreenSubject(s, v);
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
      drawContain(ctx, this.images.planet, v.x + v.w * 0.68, v.y + v.h * 0.52, v.w * 0.46, v.h * 0.9);
    }
  }

  private drawStatus(s: GameState): void {
    const parts = [`SD ${s.stardate.toFixed(1)}`, `COND ${s.condition.toUpperCase()}`, `NRG ${Math.round(s.energy)}`, `SHL ${Math.round(s.shields)}`, `TRP ${s.torpedoes}`, `HOSTILES ${s.enemiesLeft}`];
    const destroyed = s.enemiesTotal - s.enemiesLeft;
    this.stage.text(24, 46, parts.join("    "), "#9fb3d9", "13px ui-monospace, monospace");
    this.stage.text(LAYOUT.header.w - 16, 46, `OBJECTIVE  Destroy ${s.enemiesTotal} warbirds by SD ${s.deadline.toFixed(0)}  ·  ${destroyed}/${s.enemiesTotal}`, GOLD, "600 13px ui-monospace, monospace", "right");
  }

  // ---- short range sensors with coordinates

  private drawSrs(s: GameState): void {
    const r = LAYOUT.srs;
    this.panelBox(r, "SHORT-RANGE SENSORS");
    const pad = 30;
    const top = r.y + 44;
    const gsize = Math.min(r.w - pad - 24, r.h - 44 - 28);
    const cell = gsize / 8;
    const gx = r.x + pad;
    const gy = top;
    const { ctx } = this.stage;
    // coordinate labels
    for (let i = 1; i <= 8; i++) {
      this.stage.text(gx + (i - 0.5) * cell, gy - 6, String(i), MUTED, "11px ui-monospace, monospace", "center");
      this.stage.text(gx - 14, gy + (i - 0.5) * cell + 4, String(i), MUTED, "11px ui-monospace, monospace", "center");
    }
    ctx.strokeStyle = "#1b2b4a";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + i * cell, gy);
      ctx.lineTo(gx + i * cell, gy + gsize);
      ctx.moveTo(gx, gy + i * cell);
      ctx.lineTo(gx + gsize, gy + i * cell);
      ctx.stroke();
    }
    const map: Record<string, ObjectKind | undefined> = { ship: "enterprise", enemy: "enemy", starbase: "starbase", star: "star", planet: "planet" };
    for (let row = 1; row <= 8; row++) {
      for (let col = 1; col <= 8; col++) {
        const kind = map[s.sectors[row - 1]?.[col - 1] ?? ""];
        if (kind) drawObject(ctx, gx + (col - 0.5) * cell, gy + (row - 0.5) * cell, cell * 0.42, kind);
      }
    }
    this.stage.text(gx + gsize + 12, gy + 12, quadrantName(s.quadrant.row, s.quadrant.col).trim(), CYAN, "12px ui-monospace, monospace");
    this.stage.text(gx + gsize + 12, gy + 30, `Sector ${s.sector.col},${s.sector.row}`, MUTED, "11px ui-monospace, monospace");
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
    ctx.fillStyle = "#0b1322";
    roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    ctx.strokeStyle = "#1f2c46";
    ctx.lineWidth = 2;
    roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.stroke();
    ctx.fillStyle = "#b07bd0";
    roundRect(ctx, r.x + 10, r.y + 8, 14 + label.length * 7.4, 18, 8);
    ctx.fill();
    this.stage.text(r.x + 17, r.y + 21, label, "#180f22", "700 11px ui-monospace, monospace");
  }

  private drawLog(): void {
    const r = LAYOUT.message;
    this.panelBox(r, "BRIDGE COMMS");
    let y = r.y + 50;
    for (const l of this.log) {
      for (const line of wrap(l.text, 88)) {
        this.stage.text(r.x + 18, y, line, l.color, "14px ui-monospace, monospace");
        y += 20;
      }
    }
  }

  /** Navigation / weapons course: a compass rosette with the eight course directions. */
  private drawNav(s: GameState, p: Extract<Panel, { kind: "nav" }>): void {
    const r = LAYOUT.message;
    this.panelBox(r, p.mode === "torpedo" ? "TORPEDO TARGETING" : "NAVIGATION");
    const { ctx } = this.stage;
    const cx = r.x + 150;
    const cy = r.y + r.h / 2 + 10;
    const spread = 78;
    // center (Enterprise)
    drawObject(ctx, cx, cy, 16, "enterprise");
    for (let c = 1; c <= 8; c++) {
      const vec = COURSE_VECTORS[c - 1]!;
      const dx = vec[1];
      const dy = vec[0];
      const px = cx + dx * spread;
      const py = cy + dy * spread;
      const selected = p.course === c;
      // arrow
      ctx.strokeStyle = selected ? GOLD : "#3a4d74";
      ctx.lineWidth = selected ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + dx * 26, cy + dy * 26);
      ctx.lineTo(px - dx * 20, py - dy * 20);
      ctx.stroke();
      // number chip
      ctx.fillStyle = selected ? GOLD : "#16233f";
      ctx.beginPath();
      ctx.arc(px, py, 15, 0, Math.PI * 2);
      ctx.fill();
      this.stage.text(px, py + 5, String(c), selected ? "#1a0f05" : CYAN, "700 15px ui-monospace, monospace", "center");
    }
    // readouts
    const rx = r.x + 330;
    let ry = r.y + 70;
    const line = (label: string, val: string, color = WHITE) => {
      this.stage.text(rx, ry, label, MUTED, "13px ui-monospace, monospace");
      this.stage.text(rx + 150, ry, val, color, "700 15px ui-monospace, monospace");
      ry += 30;
    };
    line("COURSE", p.course ? String(p.course) : "— —", p.course ? GOLD : MUTED);
    if (p.mode !== "torpedo") line("UNIT", p.unit, CYAN);
    line("STARDATE", s.stardate.toFixed(1));
    line("DEADLINE", s.deadline.toFixed(1));
    line("QUADRANT", `${s.quadrant.col},${s.quadrant.row}`);
    line("SECTOR", `${s.sector.col},${s.sector.row}`);
    this.stage.text(rx, r.y + r.h - 22, p.prompt + "  —  pick on the bar below", GOLD, "600 13px ui-monospace, monospace");
  }

  private drawShields(s: GameState): void {
    const r = LAYOUT.message;
    this.panelBox(r, "SHIELD & ENERGY CONTROL");
    const shields = Math.floor(s.shields / ENERGY_UNIT);
    const reserve = Math.floor(s.energy / ENERGY_UNIT);
    const consumed = Math.max(0, Math.floor((MAX_ENERGY - (s.energy + s.shields)) / ENERGY_UNIT));
    const bars: [string, number, string][] = [
      ["SHIELDS", shields, "#6fa8ff"],
      ["RESERVE", reserve, "#ffcc66"],
      ["CONSUMED", consumed, "#55617d"],
    ];
    const baseY = r.y + r.h - 54;
    const maxH = r.h - 110;
    bars.forEach(([label, units, color], i) => {
      const bx = r.x + 90 + i * 150;
      const h = Math.min(maxH, (units / 25) * maxH);
      this.stage.ctx.fillStyle = "#0a1426";
      this.stage.ctx.fillRect(bx, baseY - maxH, 90, maxH);
      this.stage.ctx.fillStyle = color;
      this.stage.ctx.fillRect(bx, baseY - h, 90, h);
      this.stage.text(bx + 45, baseY + 18, label, MUTED, "12px ui-monospace, monospace", "center");
      this.stage.text(bx + 45, baseY - h - 8, String(units * 200), WHITE, "700 13px ui-monospace, monospace", "center");
    });
    this.stage.text(r.x + r.w - 20, r.y + r.h - 20, "SET SHIELD LEVEL ON THE BAR BELOW", GOLD, "600 13px ui-monospace, monospace", "right");
  }

  private drawDamage(s: GameState): void {
    const r = LAYOUT.message;
    this.panelBox(r, "ENGINEERING — DAMAGE CONTROL");
    let y = r.y + 54;
    const colW = (r.w - 40) / 2;
    SYSTEMS.forEach((name, i) => {
      const ok = (s.damage[i] ?? 0) >= 0;
      const col = i < 4 ? 0 : 1;
      const row = i % 4;
      const x = r.x + 20 + col * colW;
      const yy = y + row * 34;
      this.stage.ctx.fillStyle = ok ? "#16351f" : "#3a1717";
      roundRect(this.stage.ctx, x, yy - 16, colW - 20, 26, 6);
      this.stage.ctx.fill();
      this.stage.text(x + 10, yy + 2, name, WHITE, "13px ui-monospace, monospace");
      this.stage.text(x + colW - 32, yy + 2, ok ? "OK" : "DMG", ok ? "#8ad28a" : "#ff7b7b", "700 12px ui-monospace, monospace", "right");
    });
    this.stage.text(r.x + 20, r.y + r.h - 16, `Energy ${Math.round(s.energy)}  ·  Shields ${Math.round(s.shields)}  ·  SD ${s.stardate.toFixed(1)}`, MUTED, "12px ui-monospace, monospace");
  }

  private drawChart(s: GameState, scan: (number | null)[][]): void {
    const r = LAYOUT.message;
    this.panelBox(r, "LONG-RANGE SENSORS");
    const { ctx } = this.stage;

    // ---- layout: LCARS readout rail on the left, scope grid on the right
    const top = r.y + 40;
    const bottom = r.y + r.h - 20;
    const railX = r.x + 16;
    const railW = 148;
    const scopeX = railX + railW + 16;
    const scopeY = top;
    const scopeW = r.x + r.w - 18 - scopeX;
    const scopeH = bottom - top;
    const cellW = scopeW / 3;
    const cellH = scopeH / 3;

    // stable pseudo-random scatter so contacts sit still between frames
    const rand = (seed: number): number => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };

    // scope field
    ctx.save();
    ctx.fillStyle = "#060b16";
    roundRect(ctx, scopeX, scopeY, scopeW, scopeH, 6);
    ctx.fill();
    roundRect(ctx, scopeX, scopeY, scopeW, scopeH, 6);
    ctx.clip();

    const glyph = 11;
    let totE = 0;
    let totB = 0;
    let totS = 0;

    for (let rr = 0; rr < 3; rr++) {
      for (let cc = 0; cc < 3; cc++) {
        const x = scopeX + cc * cellW;
        const y = scopeY + rr * cellH;
        const center = rr === 1 && cc === 1;
        const absRow = s.quadrant.row - 1 + rr;
        const absCol = s.quadrant.col - 1 + cc;
        const v = scan[rr]?.[cc];

        ctx.fillStyle = v == null ? "#070c17" : center ? "#0e1a30" : "#0a1526";
        ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);
        ctx.strokeStyle = center ? GOLD : "#1d2d49";
        ctx.lineWidth = center ? 2 : 1;
        ctx.strokeRect(x + 1.5, y + 1.5, cellW - 3, cellH - 3);

        if (v == null) {
          this.stage.text(x + cellW / 2, y + cellH / 2 + 4, "·  ·  ·", "#33415e", "15px ui-monospace, monospace", "center");
          continue;
        }

        const e = Math.floor(v / 100) % 10;
        const b = Math.floor(v / 10) % 10;
        const st = v % 10;
        totE += e;
        totB += b;
        totS += st;

        // sector code (top-left) and region name (bottom)
        this.stage.text(x + 8, y + 15, String(v).padStart(3, "0"), center ? GOLD : "#4a5f86", "10px ui-monospace, monospace", "left");
        const name = quadrantName(absRow, absCol).trim();
        this.stage.text(x + cellW / 2, y + cellH - 7, name, center ? WHITE : "#6f80a6", "9px ui-monospace, monospace", "center");

        // scatter contacts as recognisable glyphs — identity reads from shape, not colour
        const place = (idx: number, kind: ObjectKind): void => {
          const seed = absRow * 97 + absCol * 31 + idx * 13 + (kind === "enemy" ? 5 : kind === "starbase" ? 2 : 0);
          const px = x + 16 + rand(seed) * (cellW - 32);
          const py = y + 24 + rand(seed + 0.5) * (cellH - 44);
          drawObject(ctx, px, py, glyph, kind);
        };
        let idx = 0;
        for (let i = 0; i < st; i++) place(idx++, "star");
        for (let i = 0; i < b; i++) place(idx++, "starbase");
        for (let i = 0; i < e; i++) place(idx++, "enemy");

        if (center) {
          drawObject(ctx, x + cellW / 2, y + cellH / 2, glyph * 1.3, "enterprise");
          this.stage.text(x + cellW / 2, y + 30, "YOU ARE HERE", GOLD, "700 9px ui-monospace, monospace", "center");
        }
      }
    }

    // crosshair axes across the whole scope (scanner feel)
    ctx.strokeStyle = "rgba(143,208,255,0.10)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(scopeX, scopeY + cellH);
    ctx.lineTo(scopeX + scopeW, scopeY + cellH);
    ctx.moveTo(scopeX, scopeY + cellH * 2);
    ctx.lineTo(scopeX + scopeW, scopeY + cellH * 2);
    ctx.moveTo(scopeX + cellW, scopeY);
    ctx.lineTo(scopeX + cellW, scopeY + scopeH);
    ctx.moveTo(scopeX + cellW * 2, scopeY);
    ctx.lineTo(scopeX + cellW * 2, scopeY + scopeH);
    ctx.stroke();
    ctx.restore();

    // ---- left LCARS rail: amber scan header + readout blocks
    ctx.fillStyle = GOLD;
    roundRect(ctx, railX, top, railW, 22, 6);
    ctx.fill();
    this.stage.text(railX + 10, top + 15, `SCAN ${String(Math.floor(s.stardate) % 1000).padStart(3, "0")}`, "#180f22", "700 11px ui-monospace, monospace", "left");

    const blocks: { label: string; value: string; tab: string }[] = [
      { label: quadrantName(s.quadrant.row, s.quadrant.col).trim().toUpperCase(), value: `QUAD ${s.quadrant.col},${s.quadrant.row}`, tab: "#b07bd0" },
      { label: "HOSTILES", value: String(totE), tab: totE > 0 ? "#ff7b7b" : "#3b4d72" },
      { label: "STARBASES", value: String(totB), tab: "#ffcc66" },
      { label: "STARS", value: String(totS), tab: "#ffe08a" },
    ];
    let by = top + 32;
    for (const blk of blocks) {
      ctx.fillStyle = "#13203a";
      roundRect(ctx, railX, by, railW, 40, 6);
      ctx.fill();
      ctx.fillStyle = blk.tab;
      roundRect(ctx, railX, by, 7, 40, 3);
      ctx.fill();
      this.stage.text(railX + 16, by + 16, blk.label, MUTED, "9px ui-monospace, monospace", "left");
      this.stage.text(railX + 16, by + 32, blk.value, WHITE, "700 14px ui-monospace, monospace", "left");
      by += 46;
    }

    this.stage.text(r.x + r.w - 18, r.y + r.h - 8, "DOPPLER ENHANCEMENT 1.362", "#55618a", "9px ui-monospace, monospace", "right");
  }

  private drawWeapons(targets: number): void {
    const r = LAYOUT.message;
    this.panelBox(r, "TACTICAL — PHASERS");
    this.stage.text(r.x + 20, r.y + 60, `Hostiles in range: ${targets}`, targets > 0 ? "#ff7b7b" : MUTED, "700 16px ui-monospace, monospace");
    this.stage.text(r.x + 20, r.y + 92, `Phaser energy available: ${this.game.phaserUnits() * 200}`, WHITE, "14px ui-monospace, monospace");
    this.stage.text(r.x + 20, r.y + 124, "Choose how much power to channel to phasers.", MUTED, "13px ui-monospace, monospace");
    this.stage.text(r.x + 20, r.y + r.h - 18, "SELECT PHASER POWER ON THE BAR BELOW", GOLD, "600 13px ui-monospace, monospace");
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
