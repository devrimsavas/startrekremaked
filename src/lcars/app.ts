import { Game, SeededRng, SYSTEMS, quadrantName } from "../game";
import type { GameEvent, GameState } from "../game";
import { drawTactical, drawObject, type ObjectKind } from "../render/tactical";
import { describeEvent, type LogLine } from "./messages";

const CONDITION_LABEL: Record<string, string> = {
  green: "GREEN",
  yellow: "YELLOW",
  red: "RED ALERT",
  docked: "DOCKED",
  none: "—",
};

/** The modern LCARS bridge. Drives the reused engine and renders its state + events. */
export class App {
  private game: Game;
  private readonly root: HTMLElement;
  private els!: {
    stardate: HTMLElement;
    condition: HTMLElement;
    enemies: HTMLElement;
    energy: HTMLElement;
    shields: HTMLElement;
    torpedoes: HTMLElement;
    quadrant: HTMLElement;
    canvas: HTMLCanvasElement;
    systems: HTMLElement;
    console: HTMLElement;
    log: HTMLElement;
    objective: HTMLElement;
    overlay: HTMLElement;
  };

  constructor(root: HTMLElement, seed = Date.now() % 2_000_000_000) {
    this.root = root;
    this.game = new Game(new SeededRng(seed));
    this.buildDom();
    this.showTitle();
  }

  private get s(): GameState {
    return this.game.state;
  }

  // ---------------------------------------------------------------- DOM

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="lcars">
        <header class="hud">
          <div class="elbow"></div>
          <div class="title">LCARS<span>· U.S.S. ENTERPRISE · TACTICAL</span></div>
          <div class="readouts">
            <div class="ro"><label>STARDATE</label><b id="r-stardate">—</b></div>
            <div class="ro"><label>CONDITION</label><b id="r-condition" class="pill">—</b></div>
            <div class="ro"><label>HOSTILES</label><b id="r-enemies">—</b></div>
            <div class="ro"><label>ENERGY</label><b id="r-energy">—</b></div>
            <div class="ro"><label>SHIELDS</label><b id="r-shields">—</b></div>
            <div class="ro"><label>TORPEDOES</label><b id="r-torps">—</b></div>
          </div>
        </header>

        <div id="objective" class="objective">—</div>

        <main class="body">
          <section class="viewer">
            <div class="panel-title"><span>SHORT-RANGE SENSORS</span><b id="r-quadrant">—</b></div>
            <canvas id="tactical" width="520" height="520"></canvas>
            <div class="legend">
              <span><canvas class="ico" data-kind="enterprise" width="26" height="26"></canvas>Enterprise (you)</span>
              <span><canvas class="ico" data-kind="enemy" width="26" height="26"></canvas>Hostile</span>
              <span><canvas class="ico" data-kind="starbase" width="26" height="26"></canvas>Starbase</span>
              <span><canvas class="ico" data-kind="star" width="26" height="26"></canvas>Star</span>
            </div>
          </section>

          <aside class="side">
            <div class="panel">
              <div class="panel-title"><span>SYSTEMS</span></div>
              <div id="systems" class="systems"></div>
            </div>
            <div class="panel">
              <div class="panel-title"><span>COMMAND</span></div>
              <div class="commands">
                <button data-cmd="warp">Warp</button>
                <button data-cmd="impulse">Impulse</button>
                <button data-cmd="phasers">Phasers</button>
                <button data-cmd="torpedo">Torpedo</button>
                <button data-cmd="shields">Shields</button>
                <button data-cmd="scan">L-R Scan</button>
                <button data-cmd="dock">Dock / Repair</button>
                <button data-cmd="report">Report</button>
              </div>
              <div id="console" class="console"></div>
            </div>
          </aside>
        </main>

        <footer class="logwrap">
          <div class="panel-title"><span>BRIDGE COMMS</span></div>
          <div id="log" class="log"></div>
        </footer>

        <div id="overlay" class="overlay"></div>
      </div>`;

    const $ = (id: string) => this.root.querySelector<HTMLElement>(id)!;
    this.els = {
      stardate: $("#r-stardate"),
      condition: $("#r-condition"),
      enemies: $("#r-enemies"),
      energy: $("#r-energy"),
      shields: $("#r-shields"),
      torpedoes: $("#r-torps"),
      quadrant: $("#r-quadrant"),
      canvas: $("#tactical") as HTMLCanvasElement,
      systems: $("#systems"),
      console: $("#console"),
      log: $("#log"),
      objective: $("#objective"),
      overlay: $("#overlay"),
    };

    this.root.querySelectorAll<HTMLButtonElement>(".commands button").forEach((b) => {
      b.addEventListener("click", () => this.openCommand(b.dataset.cmd!));
    });

    this.root.querySelectorAll<HTMLCanvasElement>("canvas.ico").forEach((c) => {
      const kind = c.dataset.kind as ObjectKind;
      drawObject(c.getContext("2d")!, c.width / 2, c.height / 2, c.width * 0.36, kind);
    });
  }

  // ---------------------------------------------------------------- title / briefing

  private showTitle(): void {
    const s = this.s;
    const target = s.enemiesTotal;
    const by = s.deadline.toFixed(0);
    this.els.overlay.innerHTML = `
      <div class="brief">
        <div class="brief-badge">◆</div>
        <h1>STAR TREK</h1>
        <p class="brief-sub">LCARS Tactical Command</p>
        <p class="brief-lede">
          You are in command of the U.S.S. Enterprise. A hostile fleet has invaded this
          region of the galaxy. Hunt the enemy ships down quadrant by quadrant and clear
          the sector before the deadline — managing energy, shields, phasers and photon
          torpedoes as you go. Dock at a starbase to repair and resupply.
        </p>
        <div class="brief-objective">
          <b>MISSION</b> Destroy all <b>${target}</b> hostile ships before stardate <b>${by}</b>.
        </div>
        <ul class="brief-how">
          <li><b>Warp / Impulse</b> — course (1–8) + distance to move between and within quadrants</li>
          <li><b>Phasers / Torpedo</b> — attack hostiles in the current quadrant</li>
          <li><b>Shields</b> — raise them before combat; <b>Dock</b> beside a starbase to resupply</li>
          <li><b>L-R Scan</b> — reveal the nine quadrants around you</li>
        </ul>
        <button id="begin" class="brief-begin">▶ Begin Mission</button>
      </div>`;
    this.els.overlay.classList.add("show");
    this.root.querySelector("#begin")!.addEventListener("click", () => this.begin());
  }

  private begin(): void {
    this.els.overlay.classList.remove("show");
    this.els.overlay.innerHTML = "";
    this.handle(this.game.startMission());
    this.render();
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    const s = this.s;
    this.els.stardate.textContent = s.stardate.toFixed(1);
    this.els.enemies.textContent = String(s.enemiesLeft);
    this.els.energy.textContent = String(Math.round(s.energy));
    this.els.shields.textContent = String(Math.round(s.shields));
    this.els.torpedoes.textContent = String(s.torpedoes);
    this.els.quadrant.textContent = quadrantName(s.quadrant.row, s.quadrant.col).trim();

    const cond = this.els.condition;
    cond.textContent = CONDITION_LABEL[s.condition] ?? s.condition;
    cond.className = "pill cond-" + s.condition;

    const destroyed = s.enemiesTotal - s.enemiesLeft;
    this.els.objective.textContent = `MISSION — Destroy ${s.enemiesTotal} hostile ships before stardate ${s.deadline.toFixed(0)}  ·  ${destroyed}/${s.enemiesTotal} down, ${s.enemiesLeft} to go`;

    this.renderSystems();
    drawTactical(this.els.canvas, s);
  }

  private renderSystems(): void {
    const s = this.s;
    this.els.systems.innerHTML = SYSTEMS.map((name, i) => {
      const dmg = s.damage[i] ?? 0;
      const ok = dmg >= 0;
      return `<div class="sys ${ok ? "ok" : "dmg"}">
        <span class="n">${name}</span>
        <span class="st">${ok ? "ONLINE" : "DAMAGED"}</span>
      </div>`;
    }).join("");
  }

  // ---------------------------------------------------------------- commands

  private openCommand(cmd: string): void {
    const c = this.els.console;
    switch (cmd) {
      case "warp":
        this.form(c, "Engage warp", [num("course", "Course 1-8", 1, 8, 1), num("dist", "Distance (quadrants)", 1, 8, 1), num("factor", "Warp factor 1-8", 1, 8, 5)], (get) =>
          this.act(this.game.navigate(get("course"), get("dist"), { kind: "warp", factor: get("factor") })),
        );
        break;
      case "impulse":
        this.form(c, "Impulse move", [num("course", "Course 1-8", 1, 8, 1), num("dist", "Distance (sectors)", 1, 9, 1)], (get) =>
          this.act(this.game.navigate(get("course"), get("dist"), { kind: "impulse" })),
        );
        break;
      case "phasers": {
        const max = this.game.phaserUnits();
        this.form(c, `Fire phasers (max ${max} units)`, [num("units", "Energy units (×200)", 1, Math.max(1, max), Math.min(5, max))], (get) =>
          this.act(this.game.firePhasers(get("units"))),
        );
        break;
      }
      case "torpedo":
        this.form(c, "Fire photon torpedo", [num("whole", "Course 1-8", 1, 8, 1), num("tenths", "Course tenths 0-9", 0, 9, 0)], (get) =>
          this.act(this.game.fireTorpedo(get("whole"), get("tenths"))),
        );
        break;
      case "shields": {
        const total = Math.round(this.s.shields + this.s.energy);
        this.form(c, `Set shields (current ${Math.round(this.s.shields)}, total ${total})`, [num("value", "Shield energy", 0, total, Math.round(this.s.shields))], (get) =>
          this.act(this.game.setShields(get("value"))),
        );
        break;
      }
      case "scan":
        this.showScan();
        break;
      case "dock":
        if (this.s.docked) this.act(this.game.repairAtStarbase());
        else this.log([{ from: "Computer", text: "Not docked. Navigate adjacent to a starbase to dock.", tone: "warn" }]);
        break;
      case "report":
        this.act(this.game.commandPanelCheck());
        this.reportStatus();
        break;
    }
  }

  private form(host: HTMLElement, title: string, fields: Field[], onSubmit: (get: (name: string) => number) => void): void {
    host.innerHTML = `<div class="form">
      <h3>${title}</h3>
      ${fields.map((f) => `<label>${f.label}<input type="number" name="${f.name}" min="${f.min}" max="${f.max}" value="${f.value}"></label>`).join("")}
      <div class="form-actions"><button class="go">Engage</button><button class="cancel">Cancel</button></div>
    </div>`;
    const get = (name: string): number => {
      const input = host.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      return input ? Number(input.value) : 0;
    };
    host.querySelector<HTMLButtonElement>(".go")!.addEventListener("click", () => {
      onSubmit(get);
      host.innerHTML = "";
    });
    host.querySelector<HTMLButtonElement>(".cancel")!.addEventListener("click", () => (host.innerHTML = ""));
  }

  private showScan(): void {
    const grid = this.game.longRangeScan();
    const fmt = (v: number | null) => (v == null ? " · " : String(v).padStart(3, "0"));
    const rows = grid.map((r) => r.map(fmt).join(" ")).join("\n");
    this.els.console.innerHTML = `<div class="form"><h3>Long-range scan</h3><pre class="scan">${rows}</pre>
      <p class="hint">Each cell: hostiles · starbases · stars. Center is your quadrant.</p></div>`;
  }

  private reportStatus(): void {
    const s = this.s;
    const damaged = SYSTEMS.filter((_, i) => (s.damage[i] ?? 0) < 0).map((n) => n);
    this.log([
      { from: "Computer", text: `Stardate ${s.stardate.toFixed(1)}. ${s.enemiesLeft} hostiles, ${s.starbasesLeft} starbases remain.`, tone: "info" },
      {
        from: "Engineering",
        text: damaged.length ? `Damaged: ${damaged.join(", ")}.` : "All systems online.",
        tone: damaged.length ? "warn" : "good",
      },
    ]);
  }

  // ---------------------------------------------------------------- engine driving

  /** Run an action's events, then resolve any scheduled enemy fire/moves, then render. */
  private act(events: GameEvent[]): void {
    this.handle(events);
    let guard = 0;
    while (this.game.timer && guard++ < 30) {
      const kind = this.game.timer.kind;
      this.handle(this.game.timerFired(kind));
    }
    this.render();
    this.checkOver();
  }

  private handle(events: GameEvent[]): void {
    const lines: LogLine[] = [];
    for (const e of events) {
      const l = describeEvent(e);
      if (l) lines.push(l);
    }
    if (lines.length) this.log(lines);
  }

  private checkOver(): void {
    if (!this.game.isOver || !this.s.gameOver) return;
    const reason = this.s.gameOver.reason;
    const rating = this.game.rating();
    const msg: Record<string, string> = {
      won: `Mission accomplished! All hostiles neutralised. Efficiency rating ${rating}.`,
      timeUp: "Time has run out. The mission is over.",
      destroyed: "The Enterprise has been destroyed.",
      stranded: "Out of energy and stranded in space.",
      relieved: "You destroyed the last starbase and were relieved of command.",
      resigned: "You resigned your command.",
    };
    this.log([{ from: "Starfleet", text: msg[reason] ?? "Mission over.", tone: reason === "won" ? "good" : "alert" }]);
    this.els.console.innerHTML = `<div class="form"><h3>${reason === "won" ? "Victory" : "Game Over"}</h3>
      <button class="go" id="again">New mission</button></div>`;
    this.root.querySelector("#again")?.addEventListener("click", () => location.reload());
  }

  private log(lines: LogLine[]): void {
    for (const l of lines) {
      const div = document.createElement("div");
      div.className = "line tone-" + l.tone;
      div.innerHTML = `<span class="from">${l.from}</span><span class="text"></span>`;
      div.querySelector(".text")!.textContent = l.text;
      this.els.log.appendChild(div);
    }
    this.els.log.scrollTop = this.els.log.scrollHeight;
  }
}

interface Field {
  name: string;
  label: string;
  min: number;
  max: number;
  value: number;
}
function num(name: string, label: string, min: number, max: number, value: number): Field {
  return { name, label, min, max, value };
}
