import "./style.css";
import { Game, SeededRng } from "./game";
import { DESIGN, Stage } from "./view/stage";
import { Starfield } from "./view/starfield";
import { runIntro } from "./scenes/intro";
import { Bridge, type BridgeEnd } from "./scenes/bridge";

const canvas = document.getElementById("screen") as HTMLCanvasElement;
const stage = new Stage(canvas);
const star = new Starfield();

const seedParam = Number(new URLSearchParams(location.search).get("seed"));
const fixedSeed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : null;

async function main(): Promise<void> {
  for (;;) {
    const seed = fixedSeed ?? Math.floor(Math.random() * 2 ** 31);
    const game = new Game(new SeededRng(seed));
    await runIntro(stage, star, game);
    const end = await new Bridge(stage, star, game).run();
    await endScreen(game, end);
  }
}

const REASONS: Record<string, string> = {
  won: "All Romulan warbirds in your perimeter have been destroyed.",
  timeUp: "The deadline passed. The Romulans deployed their fleet.",
  destroyed: "The Enterprise has been destroyed.",
  stranded: "Out of energy, stranded in deep space.",
  relieved: "You destroyed a starbase and were relieved of command.",
  resigned: "You resigned your command.",
};

async function endScreen(game: Game, end: BridgeEnd): Promise<void> {
  const s = game.state;
  const won = end.reason === "won";
  stage.onFrame((dt) => {
    star.update(dt, 0.06);
    star.draw(stage.ctx, { x: 0, y: 0, w: DESIGN.w, h: DESIGN.h }, 0.06);
    stage.ctx.fillStyle = "rgba(2,4,10,0.72)";
    stage.ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
    const cx = DESIGN.w / 2;
    stage.text(cx, 250, won ? "MISSION ACCOMPLISHED" : "MISSION OVER", won ? "#8ad28a" : "#ff7b7b", "800 48px ui-monospace, monospace", "center");
    stage.text(cx, 310, REASONS[end.reason] ?? "", "#cfe0ff", "18px ui-monospace, monospace", "center");
    stage.text(cx, 360, `Stardate ${s.stardate.toFixed(1)}  ·  ${s.enemiesTotal - s.enemiesLeft}/${s.enemiesTotal} warbirds destroyed`, "#9fb3d9", "16px ui-monospace, monospace", "center");
    stage.text(cx, 400, `EFFICIENCY RATING: ${end.rating}`, "#ff9f43", "700 22px ui-monospace, monospace", "center");
  });
  stage.setMenu({ 1: "NEW MISSION" });
  await stage.waitMenu();
  stage.clearMenu();
}

void main();
