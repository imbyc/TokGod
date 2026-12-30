import type { Annual } from "./data";
import { amount, gold, ink, painter, ranking } from "./art";
export function draw(
  canvas: HTMLCanvasElement,
  images: HTMLImageElement[],
  pet: number,
  a: Annual,
  page: number,
  progress: number,
  preview?: HTMLCanvasElement,
) {
  const { city, mascot, text, rect, g } = painter(canvas, images, pet, 960);
  const rise = Math.sin(progress * Math.PI) * 14;
  const count = (n: number) =>
    amount(Math.round(n * (1 - (1 - progress) ** 3)));
  const stamp = Date.UTC(a.year, 0, 1),
    day = new Date(stamp + a.peak * 86400000);
  const peak = `${day.getUTCMonth() + 1} 月 ${day.getUTCDate()} 日`;
  const left = (
    s: string,
    y: number,
    size: number,
    color = "white",
    max = 820,
  ) => text(s, 58, y, size, color, "left", max);
  const burst = (x: number, y: number, color: string) => {
    g.save();
    g.globalAlpha = Math.sin(progress * Math.PI);
    for (let i = 0; i < 15; i++) {
      const angle = (i * Math.PI * 2) / 15;
      for (let j = 0; j < 4; j++) {
        const r = progress * 100 + j * 8;
        rect(x + Math.cos(angle) * r, y + Math.sin(angle) * r, 7, 7, color);
      }
    }
    g.restore();
  };
  if (!a.total) {
    city(0, 630);
    text("等你来投喂", 480, 165, 75, gold);
    text(`${a.year} 年还没有用量记录`, 480, 268, 35);
    mascot(0, 480, 563, 290);
    return;
  }
  switch (page) {
    case 0:
      city(0, 630);
      text(`${a.year} 年度蹬报`, 480, 162, 93, gold, "center", 730);
      text("这一年，你负责蹬，我负责吃。", 480, 252, 39);
      mascot(0, 467, 575 - rise, 386);
      burst(190, 343, gold);
      break;
    case 1:
      city(5, 630);
      left("这一年，你喂了我", 139, 54);
      left(count(a.total), 257, 128, gold, 626);
      left("T O K E N S", 350, 42, gold);
      left("你负责蹬，我负责吃。", 442, 36, "white", 515);
      mascot(1, 762, 551 - rise, 308 + progress * 40);
      break;
    case 2: {
      city(1, 350);
      left("这一年，我们一起开饭", 71, 47, ink);
      left(`${Math.round(a.active * progress)} 天`, 188, 112, ink);
      mascot(2, 785, 302 - rise, 246);
      rect(0, 349, 960, 281, "#a3d49c");
      rect(15, 350, 930, 261, "#efffee", 16);
      const offset = (new Date(stamp).getUTCDay() + 6) % 7;
      a.days.forEach((n, i) => {
        const k = i + offset,
          x = 32 + Math.floor(k / 7) * 16.7,
          y = 371 + (k % 7) * 18;
        if (stamp + i * 86400000 > Date.parse(a.through)) return;
        const ratio = Math.pow(n / a.days[a.peak], 0.36);
        rect(
          x,
          y,
          14,
          15,
          !n ? "#dcebdc" : `hsl(${90 + ratio * 42},72%,${84 - ratio * 55}%)`,
          2,
        );
        if (i === a.peak) g.drawImage(images[4], x - 6, y - 6, 26, 22);
      });
      text(
        `最长连续 ${a.streak} 天      最忙的月份 ${a.month} 月`,
        480,
        551,
        36,
        ink,
      );
      break;
    }
    case 3: {
      city(2, 630);
      text("年度饭搭子", 480, 81, 73, ink);
      text(
        a.sources.length === 1
          ? "今年的食堂，被它承包了。"
          : "原来是它承包了我的食堂。",
        480,
        160,
        34,
        ink,
      );
      const items = ranking(a);
      items.forEach((s, i) => {
        const x =
          items.length === 1
            ? 480
            : items.length === 2
              ? [584, 376][i]
              : [480, 272, 688][i];
        const y = [350, 430, 483][i] + rise;
        text(s.name, x, y - 111, 37, ink, "center", 200);
        text(
          `${+((s.count / a.total) * 100).toFixed(1)}%`,
          x,
          y - 56,
          52,
          ink,
          "center",
          200,
        );
        const grad = g.createLinearGradient(x - 103, 0, x + 103, 0);
        grad.addColorStop(0, ["#ed9b10", "#aaa6cf", "#d97944"][i]);
        grad.addColorStop(0.45, ["#fff281", "#fff", "#ffc588"][i]);
        grad.addColorStop(1, ["#f4ab13", "#b0b1d5", "#df844e"][i]);
        rect(x - 105, y, 210, 585 - y, ink, 6);
        g.fillStyle = grad;
        g.fillRect(x - 100, y + 5, 200, 575 - y);
        rect(x - 99, y + 6, 198, 10, "#ffffff99");
        text(
          String(i + 1),
          x,
          (y + 594) / 2,
          i ? 70 : 110,
          ["#925112", "#515578", "#763721"][i],
        );
      });
      rect(144, 581, 672, 18, ink, 5);
      rect(148, 585, 664, 7, "#ece7fb");
      mascot(3, 95, 592 - rise, 181);
      break;
    }
    case 4: {
      const h = a.start,
        night = h >= 22 || h < 5;
      city(night ? 3 : h < 12 ? 1 : 2, 402);
      const color = night ? "white" : ink;
      const hh = (v: number) => String(v % 24).padStart(2, "0") + ":00";
      left(
        night
          ? "深夜投喂专家"
          : h < 9
            ? "清晨开机选手"
            : h < 12
              ? "上午火力全开"
              : h < 14
                ? "午间加餐"
                : h < 18
                  ? "下午生产队"
                  : "傍晚开饭啦",
        82,
        50,
        color,
      );
      left(`${hh(h)} – ${hh(h + 2)}`, 180, 78, night ? gold : ink, 630);
      if (night) {
        g.shadowBlur = 9;
        g.shadowColor = ink;
      }
      left(
        a.late
          ? `有 ${a.late} 天，凌晨 1 至 5 点还在开饭。`
          : "这是你投喂最多的两小时。",
        252,
        32,
        color,
        613,
      );
      g.shadowBlur = 0;
      mascot(night ? 4 : 2, 809, 363 - rise, 268);
      rect(0, 400, 960, 230, "#292562");
      rect(18, 407, 924, 208, "#151440", 17);
      const max = Math.max(...a.hours);
      a.hours.forEach((v, i) => {
        const height = ((132 * v) / max) * progress;
        rect(
          41 + i * 36.6,
          565 - height,
          29,
          height,
          i === h || i === (h + 1) % 24 ? gold : "#c798ff",
          Math.min(height / 2, 3),
        );
      });
      rect(40, 565, 880, 2, "#cdc8ed");
      for (let i = 0; i <= 24; i += 6)
        text(String(i).padStart(2, "0"), 45 + i * 36.2, 591, 24);
      break;
    }
    case 5:
      city(4, 630);
      text(`年度蹬基日 · ${peak}`, 480, 67, 42);
      text(count(a.days[a.peak]), 480, 160, 110, gold, "center", 550);
      text("T O K E N S", 480, 251, 37, gold);
      mascot(5, 480, 491 - rise, 254);
      burst(135, 163, gold);
      burst(835, 158, "#ff88dc");
      break;
    case 6:
      city(3, 630);
      rect(0, 0, 960, 630, "#11133855");
      left("你的年度身份", 93, 40);
      left(a.identity, 190, 72, gold, 485);
      a.quote.forEach((s, i) => left(s, 288 + i * 49, 34, "white", 466));
      if (preview) {
        const w = (552 * preview.width) / preview.height;
        g.imageSmoothingEnabled = true;
        g.drawImage(preview, 737 - w / 2, 38, w, 552);
      }
      break;
  }
}
