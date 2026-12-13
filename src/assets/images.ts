import admiralUrl from "./img/admiral.png";
import admiralBgUrl from "./img/admiral_bg.jpg";
import warbirdUrl from "./img/warbird.png";
import enterpriseUrl from "./img/enterprise.png";
import starbaseUrl from "./img/starbase.png";
import titleUrl from "./img/title.jpg";
import bridgeUrl from "./img/bridge.jpg";
import planet1Url from "./img/planet1.png";
import planet2Url from "./img/planet2.png";
import planet3Url from "./img/planet3.png";
import planet4Url from "./img/planet4.png";
import planet5Url from "./img/planet5.png";
import planet6Url from "./img/planet6.png";
import planet7Url from "./img/planet7.png";

export interface GameImages {
  admiral: HTMLImageElement;
  admiralBg: HTMLImageElement;
  warbird: HTMLImageElement;
  enterprise: HTMLImageElement;
  starbase: HTMLImageElement;
  title: HTMLImageElement;
  bridge: HTMLImageElement;
  planets: HTMLImageElement[];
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
  const planetUrls = [planet1Url, planet2Url, planet3Url, planet4Url, planet5Url, planet6Url, planet7Url];
  const [admiral, admiralBg, warbird, enterprise, starbase, title, bridge, ...planets] = await Promise.all([
    load(admiralUrl),
    load(admiralBgUrl),
    load(warbirdUrl),
    load(enterpriseUrl),
    load(starbaseUrl),
    load(titleUrl),
    load(bridgeUrl),
    ...planetUrls.map(load),
  ]);
  return { admiral, admiralBg, warbird, enterprise, starbase, title, bridge, planets };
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
