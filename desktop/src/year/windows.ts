import { invoke } from "@tauri-apps/api/core";
import { mount, type Exporter } from "./view";
import type { Annual } from "./data";

const exportImage: Exporter = async (url, save, name) => {
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (s) =>
    s.charCodeAt(0),
  );
  const blob = new Blob([bytes], { type: "image/png" });
  if (!save) {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return "已复制图片";
  }
  const picker = (
    window as Window & {
      showSaveFilePicker?: (options: {
        suggestedName: string;
      }) => Promise<FileSystemFileHandle>;
    }
  ).showSaveFilePicker;
  if (picker) {
    try {
      const file = await picker.call(window, { suggestedName: name });
      const writer = await file.createWritable();
      await writer.write(blob);
      await writer.close();
      return "图片已保存";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "";
      throw e;
    }
  }
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  return "已请求下载";
};
export function openAnnual(year: number, pet: number) {
  if (document.getElementById("annual-report")) return;
  const host = document.body.appendChild(document.createElement("div"));
  host.id = "annual-report";
  const focus = document.activeElement;
  const close = mount(
    host,
    invoke<Annual>("annual", { year }),
    pet,
    () => {
      close();
      if (focus instanceof HTMLElement) focus.focus();
    },
    exportImage,
  );
}
