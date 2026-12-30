import type { Annual } from "./data";
import { load, card, sprites, coverage, amount } from "./art";
import { draw } from "./story";
export type Exporter = (
  url: string,
  save: boolean,
  name: string,
) => Promise<string>;
export function mount(
  host: HTMLElement,
  data: Promise<Annual>,
  pet: number,
  close: () => void,
  send: Exporter,
  assets = sprites.map((s) => "/" + s),
) {
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
 :host{-webkit-user-select:none;user-select:none;position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#050620bf;font-family:-apple-system,'Segoe UI','Microsoft YaHei',sans-serif;color:white;color-scheme:dark}
 section{background:#14143b;border-radius:18px;overflow:hidden;width:960px;box-shadow:0 12px 50px #0007;position:relative;transform-origin:center}
 header,footer{display:flex;align-items:center;justify-content:center;height:60px;background:#191938;font-weight:750;font-size:26px;position:relative}
 footer{height:86px;background:#121233;gap:6px}button{font:inherit;color:white;background:none;cursor:pointer;border:none;border-radius:30px;padding:8px 18px;font-size:23px;font-weight:700}button:hover{filter:brightness(1.12);background-color:#ffffff20}button:focus-visible{outline:3px solid #77ddff}header button{position:absolute;right:8px;font-size:32px;color:#b9bad2}header .skip{right:75px;font-size:18px}
 canvas{display:block;width:960px;height:630px} .lime{background:#d8fc38!important;color:#101330;padding:12px 28px}footer .lime{position:absolute;right:24px}footer .back{position:absolute;left:20px;font-size:18px}footer button.dot{padding:6px}footer i{display:block;width:15px;height:15px;border-radius:100%;background:#8181a4}footer [aria-current=true] i{background:#d8fc38}
 aside{position:absolute;left:58px;top:458px;width:480px;display:flex;gap:20px;flex-wrap:wrap}aside div{border:2px solid #aaa8d9;border-radius:40px;background:#171742}aside div button{width:156px}aside>button{border:2px solid white;background:#191941;padding:12px 29px}aside .lime{border-color:transparent}output{font-weight:bold;font-size:19px;background:#121233d9;border-radius:12px;padding:5px 13px}output:empty{display:none}small{position:absolute;left:24px;color:#c4c7de;font-size:15px}main{display:grid;height:630px;place-items:center;font-size:28px}
 </style><section role="dialog" aria-modal="true" aria-label="年度蹬报"><header><span>年度蹬报</span></header><main>正在整理这一年的伙食单…</main><aside></aside><footer></footer></section>`;
  const panel = root.querySelector("section")!,
    header = root.querySelector("header")!,
    main = root.querySelector("main")!,
    aside = root.querySelector("aside")!,
    footer = root.querySelector("footer")!;
  const resize = () => {
    const k = Math.min(1, host.clientWidth / 960, host.clientHeight / 776);
    panel.style.transform = `scale(${k})`;
    panel.style.position = "absolute";
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const button = (
    parent: HTMLElement,
    label: string,
    fn: () => void,
    cls = "",
  ) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.setAttribute("aria-label", label);
    b.className = cls;
    b.onclick = fn;
    parent.append(b);
    return b;
  };
  const exit = button(header, "×", close);
  exit.setAttribute("aria-label", "关闭年度报告");
  panel.tabIndex = -1;
  panel.focus();
  panel.style.outline = "none";
  let frame = 0,
    disposed = false,
    move = (delta: number) => {};
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft")
      move(e.key === "ArrowRight" ? 1 : -1);
    else if (e.key === "Tab") {
      const all = Array.from(root.querySelectorAll<HTMLButtonElement>("button:not([hidden])"));
      const i = all.indexOf(root.activeElement as HTMLButtonElement);
      all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("keydown", keys, true);
  Promise.all([data, load(assets)])
    .then(([a, images]) => {
      if (disposed) return;
      header.querySelector("span")!.textContent = `${a.year} 年度蹬报`;
      const canvas = document.createElement("canvas");
      canvas.width = 1920;
      canvas.height = 1260;
      main.replaceChildren(canvas);
      const pages = !a.total
        ? [0]
        : a.active === 1
          ? [0, 1, 6]
          : a.active < 7
            ? [0, 1, 2, 3, 5, 6]
            : [0, 1, 2, 3, 4, 5, 6];
      let index = 0,
        receipt = false;
      const skip = button(
        header,
        "跳到分享",
        () => show(pages.length - 1),
        "skip",
      );
      move = (delta) => show(index + delta);
      function show(next: number) {
        if (next < 0 || next >= pages.length) return;
        index = next;
        const page = pages[index];
        cancelAnimationFrame(frame);
        aside.replaceChildren();
        footer.replaceChildren();
        skip.hidden = !a.total || page === 6;
        const preview = page === 6 ? card(a, images, pet, receipt) : undefined;
        const start = performance.now();
        const animate = (t: number) => {
          const p =
            document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches || page === 6
              ? 1
              : Math.max(0, Math.min(1, (t - start) / 850));
          draw(canvas, images, pet, a, page, p, preview);
          if (p < 1) frame = requestAnimationFrame(animate);
        };
        // An occluded WebView may suspend animation frames indefinitely. Never
        // leave an initial zero in the backing canvas while waiting for a frame.
        draw(canvas, images, pet, a, page, 1, preview);
        if (!document.hidden && page !== 6) frame = requestAnimationFrame(animate);
        canvas.setAttribute(
          "aria-label",
          [
            "开场",
            `年度用量 ${amount(a.total)} Tokens`,
            `活跃 ${a.active} 天，最长连续 ${a.streak} 天`,
            rankingText(),
            `最忙时段从 ${a.start} 点开始`,
            `单日纪录 ${amount(a.days[a.peak])}`,
            a.identity,
          ][page],
        );
        function rankingText() {
          return a.sources
            .map((s) => s.name + " " + amount(s.count))
            .join("，");
        }
        canvas.title = "";
        canvas.onmousemove = (e) => {
          canvas.title = "";
          if (page !== 2) return;
          const b = canvas.getBoundingClientRect(),
            x = ((e.clientX - b.left) * 960) / b.width,
            y = ((e.clientY - b.top) * 630) / b.height;
          const row = Math.floor((y - 371) / 18),
            i =
              Math.floor((x - 32) / 16.7) * 7 +
              row -
              ((new Date(Date.UTC(a.year, 0, 1)).getUTCDay() + 6) % 7);
          if (row >= 0 && row < 7 && i >= 0 && i < a.days.length) {
            const d = new Date(Date.UTC(a.year, 0, i + 1))
              .toISOString()
              .slice(0, 10);
            if (d <= a.through)
              canvas.title = `${d} · ${a.days[i].toLocaleString()} Tokens`;
          }
        };
        if (!a.total) {
          button(footer, "返回概览", close, "lime");
          return;
        }
        if (index === 0) {
          const note = document.createElement("small");
          note.textContent = `记录 ${coverage(a)}`;
          if (!a.through.endsWith("12-31"))
            note.append(document.createElement("br"), `统计截至 ${a.through}`);
          footer.append(note);
        } else button(footer, "‹ 上一页", () => move(-1), "back");
        pages.forEach((n, i) => {
          const b = button(footer, "", () => show(i), "dot");
          b.setAttribute("aria-label", `第 ${i + 1} 页`);
          b.setAttribute("aria-current", String(i === index));
          b.append(document.createElement("i"));
        });
        button(
          footer,
          page === 6 ? "重新回顾 ↻" : page === 0 ? "拆开看看 →" : "下一页 →",
          () => show(page === 6 ? 0 : index + 1),
          "lime",
        );
        if (page === 5)
          button(aside, "再放一次烟花", () => show(index)).style.cssText =
            "position:absolute;top:139px;left:316px;width:210px;font-size:17px;padding:6px";
        if (preview) {
          const toggle = document.createElement("div");
          aside.append(toggle);
          ["海报", "小票"].forEach((name, i) =>
            button(
              toggle,
              name,
              () => {
                receipt = !!i;
                show(index);
              },
              receipt === !!i ? "lime" : "",
            ),
          );
          aside.append(document.createElement("br"));
          const status = document.createElement("output");
          for (const save of [false, true])
            button(
              aside,
              save ? "保存 PNG" : "复制图片",
              async () => {
                try {
                  status.textContent = await send(
                    preview.toDataURL(),
                    save,
                    `TokGod-${a.year}-${receipt ? "receipt" : "poster"}.png`,
                  );
                } catch {
                  status.textContent = "操作失败，请重试或换一种方式";
                }
              },
              save ? "" : "lime",
            );
          aside.append(status);
        }
      }
      show(0);
    })
    .catch(() => {
      main.textContent = "年度数据或素材加载失败，请关闭后重试。";
    });
  return () => {
    disposed = true;
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("keydown", keys, true);
    host.remove();
  };
}
