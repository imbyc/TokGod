import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { rotate, title, type Mode, type Rotation, type Sample } from "./slogan";
export function useSlogan(live?: Sample) {
  const [mode, setMode] = useState<Mode>(() =>
    localStorage.sloganMode === "off"
      ? "off"
      : localStorage.sloganMode === "fixed"
        ? "fixed"
        : "dynamic",
  );
  const [rotation, setRotation] = useState<Rotation>();
  function next() {
    if (live && mode === "dynamic")
      setRotation((prev) => rotate(prev, live, Date.now(), true));
  }
  useEffect(() => {
    if (!live || mode !== "dynamic") return;
    const update = () => setRotation((prev) => rotate(prev, live, Date.now()));
    update();
    const timer = setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [live, mode]);
  const caption = title(mode, rotation?.line);
  useEffect(() => {
    localStorage.sloganMode = mode;
    document.title = caption;
    void getCurrentWindow().setTitle(caption);
  }, [mode, caption]);
  return { mode, setMode, caption, next };
}
