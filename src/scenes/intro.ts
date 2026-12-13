import type { Game } from "../game";
import { drawChrome } from "../view/frame";
import { LAYOUT, type Stage } from "../view/stage";
import { Starfield } from "../view/starfield";
import { drawUFP } from "../view/sprites";
import { drawContain, type GameImages } from "../assets/images";

const GREEN = "#7fe08a";
const WHITE = "#e8eeff";
const CYAN = "#8fd0ff";

export type IntroResult = "opened" | "ignored";

/** The cinematic opening: Data announces a priority message, then Admiral Hamilton's briefing. */
export async function runIntro(stage: Stage, star: Starfield, game: Game, images: GameImages): Promise<IntroResult> {
  let admiralShown = false;
  let lines: { text: string; color: string }[] = [];
  let typing: { full: string; shown: number } | null = null;

  const drawAdmiralScene = (): void => {
    const v = LAYOUT.viewscreen;
    drawUFP(stage.ctx, v.x + 120, v.y + v.h / 2, 96, "#4f7fb0");
    drawUFP(stage.ctx, v.x + v.w - 120, v.y + v.h / 2, 96, "#4f7fb0");
    drawContain(stage.ctx, images.admiral, v.x + v.w / 2, v.y + v.h / 2 + 10, v.w * 0.42, v.h * 1.06);
  };

  stage.onFrame((dt) => {
    star.update(dt, 0.05);
    const v = LAYOUT.viewscreen;
    star.draw(stage.ctx, v, 0.05);
    if (admiralShown) drawAdmiralScene();
    drawChrome(stage, "STAR TREK  ·  THE ROMULAN ENCROACHMENT");
    drawMessagePanel(stage, lines, typing);
  });

  // 1) Data
  lines = [
    { text: "LT.CMDR. DATA:", color: GREEN },
    { text: "Incoming priority-one sub-space message", color: WHITE },
    { text: "from Starfleet Command, Captain.", color: WHITE },
  ];
  stage.setMenu({ 1: "OPEN", 10: "IGNORE" });
  const choice = await stage.waitMenu();

  if (choice === 10) {
    lines = [
      { text: "CAPT. PICARD:", color: CYAN },
      { text: "I'll view it in my ready room, Mr. Data.", color: WHITE },
      { text: "Number One, you have the bridge.", color: WHITE },
    ];
    stage.setMenu({ 1: "CONTINUE" });
    await stage.waitMenu();
    stage.clearMenu();
    return "ignored";
  }

  // 2) Admiral Hamilton
  admiralShown = true;
  lines = [{ text: "ADMIRAL HAMILTON  ·  STARFLEET COMMAND", color: CYAN }];
  const full =
    "I'm Admiral Hamilton of Starfleet Command. As of stardate 48020 we are at war with the " +
    "Romulans. Half the fleet is away intercepting the Romulan threat; the rest stand by. Your " +
    "mission: search your assigned perimeter of space and destroy every Romulan warbird before " +
    `stardate ${game.state.deadline.toFixed(1)} — after which they will have deployed enough warbirds to overpower ` +
    "Starfleet and capture Federation headquarters. It is vital that you succeed.    — STARFLEET OUT —";
  typing = { full, shown: 0 };
  stage.onFrame((dt) => {
    star.update(dt, 0.05);
    const v = LAYOUT.viewscreen;
    star.draw(stage.ctx, v, 0.05);
    drawAdmiralScene();
    if (typing) typing.shown = Math.min(typing.full.length, typing.shown + dt * 55);
    drawChrome(stage, "STAR TREK  ·  THE ROMULAN ENCROACHMENT");
    drawMessagePanel(stage, lines, typing);
  });
  stage.setMenu({ 1: "CONTINUE" });
  for (;;) {
    await stage.waitMenu();
    if (typing && typing.shown >= typing.full.length) break;
    if (typing) typing.shown = typing.full.length; // first click finishes the typing
  }
  stage.clearMenu();
  return "opened";
}

function drawMessagePanel(stage: Stage, lines: { text: string; color: string }[], typing: { full: string; shown: number } | null): void {
  const r = LAYOUT.message;
  let y = r.y + 54;
  const x = r.x + 20;
  for (const l of lines) {
    stage.text(x, y, l.text, l.color, "600 15px ui-monospace, monospace");
    y += 24;
  }
  if (typing) {
    const shown = typing.full.slice(0, Math.floor(typing.shown));
    for (const line of wrap(shown, 88)) {
      stage.text(x, y, line, "#cfe0ff", "15px ui-monospace, monospace");
      y += 21;
    }
    // caret
    if (typing.shown < typing.full.length && Math.floor(performance.now() / 300) % 2 === 0) {
      // (simple blink; position not critical)
    }
  }
}

function wrap(text: string, max: number): string[] {
  const words = text.split(" ");
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > max) {
      out.push(line);
      line = w;
    } else {
      line = (line + " " + w).trim();
    }
  }
  if (line) out.push(line);
  return out;
}
