import type { Annual } from "./data";
export const gold = "#fff19a",
  ink = "#101334",
  lime = "#d6ff39";
export function amount(n: number) {
  const divisor = n >= 1e8 ? 1e8 : n >= 1e4 ? 1e4 : 1;
  return (
    String(+(n / divisor).toFixed(2)) +
    (divisor === 1 ? "" : divisor === 1e8 ? " 亿" : " 万")
  );
}
export const sprites = [
  "scenes/year-city.png",
  "scenes/year-pets.png",
  "pets/hamster-0.png",
  "pets/vortex-0.png",
  "scenes/crown.png",
];
export async function load(sources: string[]) {
  return Promise.all(
    sources.map(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img;
    }),
  );
}
export function painter(
  canvas: HTMLCanvasElement,
  images: HTMLImageElement[],
  pet: number,
  width: number,
) {
  const g = canvas.getContext("2d")!;
  const scale = canvas.width / width;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.imageSmoothingEnabled = false;
  function text(
    s: string,
    x: number,
    y: number,
    size: number,
    color = "white",
    align: CanvasTextAlign = "center",
    max = width - 40,
    weight = 800,
  ) {
    g.fillStyle = color;
    g.font = `${weight} ${size}px -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillText(s, x, y, max);
  }
  function rect(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    r = 0,
  ) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.fill();
  }
  function city(i: number, h: number, w = width, x = 0, y = 0) {
    g.drawImage(
      images[0],
      (i % 2) * 627 + 3,
      Math.floor(i / 2) * 418 + 3,
      621,
      412,
      x,
      y,
      w,
      h,
    );
  }
  function mascot(i: number, x: number, bottom: number, size: number) {
    if (pet === 1 || pet === 2) {
      const img = images[pet + 1],
        h = (size * 0.78 * img.height) / img.width;
      g.drawImage(img, x - size * 0.39, bottom - h, size * 0.78, h);
      if (i === 5 || i === 1)
        g.drawImage(
          images[4],
          x - size * 0.14,
          bottom - h - size * 0.13,
          size * 0.28,
          size * 0.19,
        );
      return;
    }
    const feet = [453, 459, 431, 435, 460, 450][i];
    g.drawImage(
      images[1],
      (i % 3) * 512,
      Math.floor(i / 3) * 512,
      512,
      512,
      x - size / 2,
      bottom - (feet * size) / 512,
      size,
      size,
    );
  }
  return { g, text, rect, city, mascot };
}
export function ranking(a: Annual) {
  return a.sources.length <= 3
    ? a.sources
    : [
        ...a.sources.slice(0, 2),
        {
          name: "其他",
          count: a.sources.slice(2).reduce((s, r) => s + r.count, 0),
        },
      ];
}
export function coverage(a: Annual) {
  return `${a.first.replaceAll("-", ".")} — ${a.last.replaceAll("-", ".")}`;
}
export function card(
  a: Annual,
  images: HTMLImageElement[],
  pet: number,
  receipt: boolean,
) {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = receipt ? 2160 : 1680;
  const { g, text, rect, city, mascot } = painter(c, images, pet, 1080);
  if (!receipt) {
    rect(0, 0, 1080, 1680, gold, 60);
    g.beginPath();
    g.rect(20, 20, 1040, 1640);
    g.clip();
    rect(0, 0, 1080, 1680, ink);
    city(4, 1100, 1440, -180, 200);
    const fade = g.createLinearGradient(0, 200, 0, 410);
    fade.addColorStop(0, ink);
    fade.addColorStop(1, "transparent");
    g.fillStyle = fade;
    g.fillRect(0, 195, 1080, 220);
    text(`TokGod · ${a.year}`, 540, 135, 64);
    text(amount(a.total), 540, 330, 166, gold, "center", 950);
    text("T O K E N S", 540, 488, 65);
    mascot(5, 540, 1050, 620);
    rect(0, 1245, 1080, 435, ink);
    text(a.identity, 540, 1325, 124, gold, "center", 940);
    text(`活跃 ${a.active} 天  ·  连续 ${a.streak} 天`, 540, 1460, 64);
    text(coverage(a), 540, 1585, 38, "#bec3e2");
    return c;
  }
  g.beginPath();
  for (let i = 0; i <= 36; i++) g.lineTo(i * 30, i % 2 ? 32 : 0);
  for (let i = 36; i >= 0; i--) g.lineTo(i * 30, 2160 - (i % 2 ? 32 : 0));
  g.closePath();
  g.fillStyle = "#fff9eb";
  g.fill();
  mascot(2, 540, 305, 300);
  text("蹬糕大食堂", 540, 448, 142, ink);
  text(`${a.year} 年度伙食单`, 540, 585, 83, ink);
  const line = (y: number) => {
    for (let x = 70; x < 995; x += 40) rect(x, y, 24, 6, ink);
  };
  function row(label: string, value: string, y: number, size = 72) {
    text(label, 76, y, size, ink, "left", 385);
    text(value, 1004, y, size, ink, "right", 530);
  }
  line(674);
  const entries = ranking(a);
  entries.forEach((s, i) =>
    row(s.name, amount(s.count), 865 + 110 * (i - (entries.length - 1) / 2)),
  );
  line(1050);
  row("合计", amount(a.total), 1155, 96);
  text("T O K E N S", 1000, 1252, 45, ink, "right");
  line(1310);
  row("活跃天数", `${a.active} 天`, 1390);
  row("单日纪录", amount(a.days[a.peak]), 1500);
  g.save();
  g.translate(540, 1715);
  g.rotate(-0.18);
  g.strokeStyle = "#c83226";
  g.lineWidth = 14;
  g.strokeRect(-296, -95, 592, 190);
  text(a.active < 7 ? "已开饭" : "已吃撑", 0, 0, 143, "#c83226");
  g.restore();
  for (let x = 127; x < 947; x += 17) rect(x, 1900, 4 + (x % 11), 96, ink);
  text("TokGod", 540, 2050, 65, ink);
  text(coverage(a), 540, 2110, 32, ink);
  return c;
}
