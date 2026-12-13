import { Game, SYSTEMS, quadrantName } from "../game";
import type { GameEvent, GameState } from "../game";
import { drawChrome } from "../view/frame";
import { LAYOUT, type Stage } from "../view/stage";
import { Starfield } from "../view/starfield";
import { drawObject, type ObjectKind } from "../render/tactical";
import { drawContain, type GameImages } from "../assets/images";

const GOLD = "#ff9f43";
const WHITE = "#e8eeff";
const MUTED = "#7f8db0";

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

/** The bridge: a menu-driven command loop (keyboard + mouse) over the engine. */
export class Bridge {
  private log: LogLine[] = [];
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
        return { reason: this.s.gameOver.reason, rating: this.game.rating() };
      }
      this.stage.setMenu(ROOT_MENU);
      const sel = await this.stage.waitMenu();
      if (sel === 0) continue; // cancelled because the game ended while waiting
      await this.command(sel);
    }
  }

  private async command(sel: number): Promise<void> {
    const g = this.game;
    if (this.game.isOver) return;
    switch (sel) {
      case 1: {
        const c = await this.chooseNumber("Helm: set warp course (1-8)", 8);
        const d = await this.chooseNumber("Helm: distance in quadrants (1-8)", 8);
        this.warpFx = 1.1;
        this.act(g.navigate(c, d, { kind: "warp", factor: 5 }));
        break;
      }
      case 2: {
        const c = await this.chooseNumber("Helm: set impulse course (1-8)", 8);
        const d = await this.chooseNumber("Helm: distance in sectors (1-8)", 8);
        this.act(g.navigate(c, d, { kind: "impulse" }));
        break;
      }
      case 3: {
        const max = g.phaserUnits();
        if (max <= 0) {
          this.push({ text: "WORF: Phasers unavailable — insufficient energy.", color: "#ff7b7b" });
          break;
        }
        const pick = await this.choosePreset("Worf: phaser power", ["QUARTER", "HALF", "THREE-QTR", "FULL"]);
        const units = Math.max(1, Math.round((max * pick) / 4));
        this.flash = 0.25;
        this.act(g.firePhasers(units));
        break;
      }
      case 4: {
        const c = await this.chooseNumber("Worf: photon torpedo course (1-8)", 8);
        this.flash = 0.2;
        this.act(g.fireTorpedo(c, 0));
        break;
      }
      case 5: {
        const total = Math.round(this.s.shields + this.s.energy);
        const pick = await this.choosePreset("Shields", ["DOWN", "QUARTER", "HALF", "FULL"]);
        const value = Math.round((total * (pick - 1)) / 3);
        this.act(g.setShields(value));
        break;
      }
      case 6:
        this.scan();
        break;
      case 7:
        if (this.s.docked) this.act(g.repairAtStarbase());
        else this.push({ text: "COMPUTER: Move adjacent to a starbase to dock.", color: MUTED });
        break;
      case 8:
        this.report();
        break;
    }
  }

  // ---- menu-driven numeric input (keyboard + mouse, via the shared menu bar)

  private async chooseNumber(prompt: string, n: number): Promise<number> {
    this.push({ text: prompt, color: GOLD });
    const slots: Record<number, string> = {};
    for (let i = 1; i <= n; i++) slots[i] = String(i);
    this.stage.setMenu(slots);
    return this.stage.waitMenu();
  }

  private async choosePreset(prompt: string, labels: string[]): Promise<number> {
    this.push({ text: `${prompt}:`, color: GOLD });
    const slots: Record<number, string> = {};
    labels.forEach((l, i) => (slots[i + 1] = l));
    this.stage.setMenu(slots);
    return this.stage.waitMenu();
  }

  // ---- engine driving

  private act(events: GameEvent[]): void {
    this.consume(events);
    // Reset the enemy-turn clock so the next hostile action is a fair interval away.
    this.turnClock = 0;
  }

  private consume(events: GameEvent[]): void {
    for (const e of events) {
      const l = describe(e);
      if (l) this.push(l);
      if (e.type === "enterpriseHit" || e.type === "enterpriseHitByTorpedo") this.flash = 0.3;
    }
  }

  private scan(): void {
    const grid = this.game.longRangeScan();
    const fmt = (v: number | null) => (v == null ? " ·· " : String(v).padStart(3, "0"));
    this.push({ text: "SCIENCE: Long-range scan (hostiles·bases·stars):", color: GOLD });
    for (const row of grid) this.push({ text: "   " + row.map(fmt).join("   "), color: "#9fe0ff" });
  }

  private report(): void {
    const s = this.s;
    const damaged = SYSTEMS.filter((_, i) => (s.damage[i] ?? 0) < 0);
    this.push({ text: `COMPUTER: SD ${s.stardate.toFixed(1)} — ${s.enemiesLeft} hostiles, ${s.starbasesLeft} starbases remain.`, color: WHITE });
    this.push({ text: damaged.length ? `ENGINEERING: Damaged — ${damaged.join(", ")}.` : "ENGINEERING: All systems online.", color: damaged.length ? "#ffcc66" : "#8ad28a" });
  }

  private push(l: LogLine): void {
    this.log.push(l);
    if (this.log.length > 7) this.log.shift();
  }

  // ---- rendering

  private frame(dt: number): void {
    const s = this.s;
    if (this.warpFx > 0) this.warpFx = Math.max(0, this.warpFx - dt);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);

    // Enemy turns happen in real time: the Romulans act once per interval while you
    // decide, rather than all at once.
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
    this.drawLog();
  }

  /** What the main viewer shows: a starbase when docked, warbirds in a fight, else a nearby planet. */
  private drawViewscreenSubject(s: GameState, v: { x: number; y: number; w: number; h: number }): void {
    const ctx = this.stage.ctx;
    if (s.docked) {
      drawContain(ctx, this.images.starbase, v.x + v.w / 2, v.y + v.h / 2, v.w * 0.4, v.h * 0.92);
      return;
    }
    const enemies = s.enemiesHere;
    if (enemies > 0) {
      const n = Math.min(enemies, 3);
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const cx = v.x + v.w * (0.3 + 0.4 * t);
        const cy = v.y + v.h * (0.44 + (i % 2) * 0.1);
        drawContain(ctx, this.images.warbird, cx, cy, v.w * 0.32, v.h * 0.5);
      }
      return;
    }
    const hasPlanet = s.sectors.some((row) => row?.includes("planet"));
    if (hasPlanet) drawContain(ctx, this.images.planet, v.x + v.w * 0.66, v.y + v.h * 0.52, v.w * 0.5, v.h * 0.92);
  }

  private drawStatus(s: GameState): void {
    const parts = [
      `SD ${s.stardate.toFixed(1)}`,
      `COND ${s.condition.toUpperCase()}`,
      `NRG ${Math.round(s.energy)}`,
      `SHL ${Math.round(s.shields)}`,
      `TRP ${s.torpedoes}`,
      `HOSTILES ${s.enemiesLeft}`,
    ];
    const destroyed = s.enemiesTotal - s.enemiesLeft;
    this.stage.text(LAYOUT.header.w - 16, 24, `OBJECTIVE  Destroy ${s.enemiesTotal} warbirds by SD ${s.deadline.toFixed(0)}  ·  ${destroyed}/${s.enemiesTotal}`, GOLD, "600 13px ui-monospace, monospace", "right");
    this.stage.text(24, 46, parts.join("    "), "#9fb3d9", "13px ui-monospace, monospace");
  }

  private drawSrs(s: GameState): void {
    const r = LAYOUT.srs;
    const gx = r.x + 40;
    const gy = r.y + 40;
    const gsize = Math.min(r.w - 60, r.h - 56);
    const cell = gsize / 8;
    const { ctx } = this.stage;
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
        if (kind) drawObject(ctx, gx + (col - 0.5) * cell, gy + (row - 0.5) * cell, cell * 0.4, kind);
      }
    }
    this.stage.text(r.x + 16, r.y + r.h - 12, quadrantName(s.quadrant.row, s.quadrant.col).trim(), MUTED, "12px ui-monospace, monospace");
  }

  private drawLog(): void {
    const r = LAYOUT.message;
    let y = r.y + 48;
    for (const l of this.log) {
      for (const line of wrap(l.text, 84)) {
        this.stage.text(r.x + 18, y, line, l.color, "14px ui-monospace, monospace");
        y += 20;
      }
    }
  }
}

function describe(e: GameEvent): LogLine | null {
  const C = { info: "#cfe0ff", good: "#8ad28a", warn: "#ffcc66", alert: "#ff7b7b", data: "#7fe08a" };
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
