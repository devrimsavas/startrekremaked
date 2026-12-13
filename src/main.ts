import "./style.css";
import { Game, SeededRng } from "./game";
import { DESIGN, Stage } from "./view/stage";
import { Starfield } from "./view/starfield";
import { runIntro } from "./scenes/intro";
import { Bridge, type BridgeEnd } from "./scenes/bridge";
import { loadImages, drawContain, type GameImages } from "./assets/images";

const canvas = document.getElementById("screen") as HTMLCanvasElement;
const stage = new Stage(canvas);
const star = new Starfield();

const seedParam = Number(new URLSearchParams(location.search).get("seed"));
const fixedSeed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : null;

async function main(): Promise<void> {
  // loading
  stage.onFrame(() => {
    stage.ctx.fillStyle = "#02030a";
    stage.ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
    stage.text(DESIGN.w / 2, DESIGN.h / 2, "LOADING...", "#6699ff", "700 20px ui-monospace, monospace", "center");
  });
  const images = await loadImages();

  await runTitle(images);
  for (;;) {
    const seed = fixedSeed ?? Math.floor(Math.random() * 2 ** 31);
    const game = new Game(new SeededRng(seed));
    await runIntro(stage, star, game, images);
    const end = await new Bridge(stage, star, game, images).run();
    await endScreen(game, end, images);
  }
}

function coverImage(img: HTMLImageElement): void {
  const scale = Math.max(DESIGN.w / img.width, DESIGN.h / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  stage.ctx.drawImage(img, (DESIGN.w - w) / 2, (DESIGN.h - h) / 2, w, h);
}

async function runTitle(images: GameImages): Promise<void> {
  let t = 0;
  stage.onFrame((dt) => {
    t += dt;
    coverImage(images.title);
    stage.ctx.fillStyle = "rgba(2,4,12,0.45)";
    stage.ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
    drawContain(stage.ctx, images.enterprise, DESIGN.w / 2, 300, DESIGN.w * 0.62, 320);
    stage.text(DESIGN.w / 2, 500, "STAR TREK", "#ffcc66", "800 72px ui-monospace, monospace", "center");
    stage.text(DESIGN.w / 2, 548, "THE ROMULAN ENCROACHMENT", "#8fd0ff", "600 24px ui-monospace, monospace", "center");
    if (Math.floor(t * 1.5) % 2 === 0) {
      stage.text(DESIGN.w / 2, 620, "PRESS  1  OR  CLICK  BEGIN", "#cfe0ff", "16px ui-monospace, monospace", "center");
    }
  });
  stage.setMenu({ 1: "BEGIN" });
  await stage.waitMenu();
  stage.clearMenu();
}

const REASONS: Record<string, string> = {
  won: "All Romulan warbirds in your perimeter have been destroyed.",
  timeUp: "The deadline passed. The Romulans deployed their fleet.",
  destroyed: "The Enterprise has been destroyed.",
  stranded: "Out of energy, stranded in deep space.",
  relieved: "You destroyed a starbase and were relieved of command.",
  resigned: "You resigned your command.",
};

async function endScreen(game: Game, end: BridgeEnd, images: GameImages): Promise<void> {
  const s = game.state;
  const won = end.reason === "won";
  stage.onFrame((dt) => {
    star.update(dt, 0.06);
    star.draw(stage.ctx, { x: 0, y: 0, w: DESIGN.w, h: DESIGN.h }, 0.06);
    if (won) drawContain(stage.ctx, images.enterprise, DESIGN.w / 2, 170, DESIGN.w * 0.4, 180);
    stage.ctx.fillStyle = "rgba(2,4,10,0.55)";
    stage.ctx.fillRect(0, 0, DESIGN.w, DESIGN.h);
    const cx = DESIGN.w / 2;
    stage.text(cx, 300, won ? "MISSION ACCOMPLISHED" : "MISSION OVER", won ? "#8ad28a" : "#ff7b7b", "800 48px ui-monospace, monospace", "center");
    stage.text(cx, 346, REASONS[end.reason] ?? "", "#cfe0ff", "18px ui-monospace, monospace", "center");
    stage.text(cx, 388, `Stardate ${s.stardate.toFixed(1)}  ·  ${s.enemiesTotal - s.enemiesLeft}/${s.enemiesTotal} warbirds destroyed`, "#9fb3d9", "16px ui-monospace, monospace", "center");
    stage.text(cx, 430, `EFFICIENCY RATING: ${end.rating}`, "#ff9f43", "700 22px ui-monospace, monospace", "center");
  });
  stage.setMenu({ 1: "NEW MISSION" });
  await stage.waitMenu();
  stage.clearMenu();
}

void main();
