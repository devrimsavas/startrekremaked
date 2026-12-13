import admiralUrl from "./img/admiral.png";
import warbirdUrl from "./img/warbird.png";
import enterpriseUrl from "./img/enterprise.png";
import starbaseUrl from "./img/starbase.png";
import planetUrl from "./img/planet.png";
import titleUrl from "./img/title.jpg";

export interface GameImages {
  admiral: HTMLImageElement;
  warbird: HTMLImageElement;
  enterprise: HTMLImageElement;
  starbase: HTMLImageElement;
  planet: HTMLImageElement;
  title: HTMLImageElement;
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function loadImages(): Promise<GameImages> {
  const [admiral, warbird, enterprise, starbase, planet, title] = await Promise.all([
    load(admiralUrl),
    load(warbirdUrl),
    load(enterpriseUrl),
    load(starbaseUrl),
    load(planetUrl),
    load(titleUrl),
  ]);
  return { admiral, warbird, enterprise, starbase, planet, title };
}

/** Draw an image scaled to fit (contain) inside a box, centered. */
export function drawContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
): void {
  const scale = Math.min(maxW / img.width, maxH / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}
