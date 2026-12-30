import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { invoke } from "@tauri-apps/api/core";

const Icons = createContext<Record<string, string>>({});
export function SourceIcons({ children }: { children: ReactNode }) {
  const [images, setImages] = useState<Record<string, string>>({});
  useEffect(() => {
    invoke<Record<string, string>>("source_icons")
      .then(setImages)
      .catch(() => setImages({}));
  }, []);
  return <Icons.Provider value={images}>{children}</Icons.Provider>;
}

// Static URL literals let Vite fingerprint and embed the same PNGs as the native Mac app.
const bundled: Record<string, string> = {
  codex: new URL("../assets/icons/codex.png", import.meta.url).href,
  claude: new URL("../assets/icons/claude.png", import.meta.url).href,
  antigravity: new URL("../assets/icons/antigravity.png", import.meta.url).href,
  cursor: new URL("../assets/icons/cursor.png", import.meta.url).href,
};

// Used for other sources and as a last resort if a bundled asset fails to decode.
const symbols: Record<string, [string, string]> = {
  codex: ["#405cc1", "M6 8l4 4-4 4m6 0h6"],
  claude: ["#c75829", "M12 4v16M4 12h16M6.5 6.5l11 11m0-11-11 11"],
  cursor: ["#087661", "M5 4l14 7-6 2-2 6zM13 13l6 6"],
  grok: ["#7943b5", "M12 3q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9z"],
};
export function SourceIcon({ id }: { id: string }) {
  const images = useContext(Icons);
  const [broken, setBroken] = useState<string[]>([]);
  const src = [images[id], bundled[id]].find(
    (url) => typeof url === "string" && !broken.includes(url),
  );
  if (src)
    return (
      <img
        className="source-icon"
        key={src}
        src={src}
        alt=""
        draggable={false}
        onError={() => setBroken((failed) => [...failed, src])}
      />
    );
  const [bg, path] = Object.hasOwn(symbols, id)
    ? symbols[id]
    : ["#59667b", "M5 9l7-4 7 4-7 4zM5 14l7 4 7-4"];
  return (
    <svg className="source-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill={bg} />
      <path
        d={path}
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
