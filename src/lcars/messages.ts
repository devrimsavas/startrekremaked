import { systemName } from "../game";
import type { GameEvent } from "../game";

/** One log line produced from a game event: a speaker tag and the message text. */
export interface LogLine {
  from: string;
  text: string;
  tone: "info" | "good" | "warn" | "alert";
}

/** Turn an engine event into a bridge-comms log line. Unlisted events fall back to a readable default. */
export function describeEvent(e: GameEvent): LogLine | null {
  switch (e.type) {
    case "missionStart":
      return line("Computer", `Mission underway. Entering ${e.quadrant.trim()}.`, "info");
    case "enteredQuadrant":
      return line("Data", `Now in ${e.quadrant.trim()}.`, "info");
    case "warpEngaged":
      return line("Helm", e.impulse ? "Impulse engines engaged." : `Warp ${e.velocity}, engaged.`, "info");
    case "enemiesDetected":
      return line("Worf", `${e.count} hostile ${e.count === 1 ? "ship" : "ships"} detected. Shields recommended.`, "alert");
    case "shieldsLow":
      return line("Worf", "Shields are dangerously low.", "warn");
    case "attackingFirst":
      return line("Worf", "The enemy is firing!", "alert");
    case "phasersFired":
      return line("Tactical", `Phasers fired at ${e.targets} target${e.targets === 1 ? "" : "s"}.`, "info");
    case "phaserHit":
      return line("Tactical", `Hit at (${e.sector.col},${e.sector.row}) for ${e.damage}. Enemy at ${e.remaining} energy.`, "good");
    case "phasersOutOfRange":
      return line("Tactical", "Target out of phaser range.", "warn");
    case "noTargets":
      return line("Worf", "No enemy ships in this quadrant.", "info");
    case "torpedoLaunched":
      return line("Tactical", "Photon torpedo away.", "info");
    case "torpedoMissed":
      return line("Tactical", e.enemy ? "Enemy torpedo missed." : "Torpedo missed.", "warn");
    case "torpedoHitStar":
      return line("Science", `Torpedo absorbed by a star at (${e.sector.col},${e.sector.row}).`, "warn");
    case "torpedoHitPlanet":
      return line("Science", `Torpedo struck a planet at (${e.sector.col},${e.sector.row}).`, "warn");
    case "enemyDestroyed":
      return line("Tactical", `Enemy destroyed at (${e.sector.col},${e.sector.row})!${e.quadrantSecured ? " Quadrant secured." : ""}`, "good");
    case "enemyCriticalDamage":
      return line("Worf", `Enemy at (${e.sector.col},${e.sector.row}) is heavily damaged.`, "good");
    case "enemyArmingWeapons":
      return line("Worf", `Enemy at (${e.sector.col},${e.sector.row}) is arming weapons.`, "warn");
    case "enemyTorpedoFired":
      return line("Worf", "Enemy torpedo incoming!", "alert");
    case "enterpriseHitByTorpedo":
      return line("Damage", `Torpedo impact! ${e.damage} damage to the hull.`, "alert");
    case "enterpriseHit":
      return line("Damage", `We're hit! ${e.damage} damage from (${e.from.col},${e.from.row}).`, "alert");
    case "shieldsStatus":
      return line("Shields", `Shields at ${e.percent}%.`, e.percent < 30 ? "warn" : "info");
    case "shieldsDroppedForDocking":
      return line("Computer", "Shields lowered for docking.", "info");
    case "docked":
      return line("Computer", `Docked at starbase ${e.number}. Resupplying.`, "good");
    case "undocked":
      return line("Helm", "Cleared the starbase. Underway.", "info");
    case "starbaseInProximity":
      return line("Ops", `Starbase ${e.number} within range.`, "info");
    case "systemDamaged":
      return line("Engineering", `${systemName(e.system)} damaged (${e.cause === "hit" ? "enemy fire" : "malfunction"}).`, "warn");
    case "systemRepaired":
      return line("La Forge", `${systemName(e.system)} back online.`, "good");
    case "systemImproved":
      return line("La Forge", `${systemName(e.system)} repairs progressing.`, "info");
    case "warpEnginesDamaged":
      return line("Engineering", "Warp engines are damaged — impulse only.", "warn");
    case "navigationBlocked":
      return line("Helm", `Course blocked by a ${e.obstacle} at (${e.sector.col},${e.sector.row}).`, "warn");
    case "galaxyEdge":
      return line("Helm", "We've reached the edge of the galaxy.", "warn");
    case "warpCoreBreach":
      return line("Engineering", `Warp core breach at (${e.sector.col},${e.sector.row})!`, "alert");
    case "hullBreach":
      return line("Damage", "Hull breach! Critical damage.", "alert");
    case "lowEnergy":
      return line("La Forge", e.critical ? "Energy reserves critical!" : "Energy running low.", e.critical ? "alert" : "warn");
    case "reserveExhausted":
      return line("Engineering", "Reserve energy exhausted.", "alert");
    case "insufficientEnergy":
      return line("Engineering", e.rerouted ? "Energy rerouted to cover the shortfall." : "Insufficient energy.", "warn");
    case "deadlineNear":
      return line("Computer", `Only ${e.stardatesLeft} stardates remain.`, "warn");
    case "timePasses":
      return line("Computer", `Stardate ${e.stardate.toFixed(1)}.`, "info");
    case "starbaseDestroyed":
      return line("Computer", e.byPlayer ? "You destroyed a starbase!" : "A starbase was destroyed.", "alert");
    case "starbaseHit":
      return line("Worf", `Starbase ${e.number} hit — shields at ${e.shieldsPercent}%.`, "warn");
    case "gameOver":
      return null; // handled separately by the app
    default:
      return null;
  }
}

function line(from: string, text: string, tone: LogLine["tone"]): LogLine {
  return { from, text, tone };
}
