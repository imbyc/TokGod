import { useEffect, useRef, useState } from "react";
import { pets, sprite } from "./model";
import "./feeding.css";

const bites = ["啊呜！", "咔嚓！", "咻！"];
const framesPerBite = 6;

// Each button owns its animation. Feeding never changes the title or usage data.
export function FeedingPet({
  pet,
  small = false,
}: {
  pet: number;
  small?: boolean;
}) {
  const [meal, setMeal] = useState({ id: 0, combo: 0 });
  const [step, setStep] = useState(0);
  const frame = step < 0 ? 6 : step % framesPerBite;
  const last = useRef(-Infinity);
  const streak = useRef(0);
  const full = meal.combo >= 3;
  const period = meal.combo === 1 ? (small ? 510 : 405) : 285;
  const duration = period * (small && !full ? 1 : 3);
  const eating = meal.combo > 0 && frame !== 6;
  function feed() {
    const now = performance.now();
    const again = now - last.current < 800;
    last.current = now;
    streak.current = again ? Math.min(streak.current + 1, 3) : 1;
    const combo = streak.current;
    setStep(0);
    setMeal((m) => ({ id: m.id + 1, combo }));
  }
  useEffect(() => {
    if (!meal.combo) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const start = performance.now();
    const chew = reduced ? 340 : duration;
    const end = chew + (full ? 1100 : 0);
    let timer: number;
    function tick() {
      const elapsed = performance.now() - start;
      if (elapsed >= end) {
        setStep(0);
        setMeal((m) => (m.id === meal.id ? { ...m, combo: 0 } : m));
        return;
      }
      if (elapsed >= chew) {
        setStep(-1);
        timer = window.setTimeout(tick, end - elapsed);
        return;
      }
      const index = Math.floor((elapsed * framesPerBite) / period);
      setStep(reduced ? 15 : index);
      timer = window.setTimeout(
        tick,
        reduced
          ? chew
          : Math.ceil(((index + 1) * period) / framesPerBite - elapsed),
      );
    }
    tick();
    return () => window.clearTimeout(timer);
  }, [meal, duration, full, period]);
  return (
    <button
      type="button"
      className={`feed ${small ? "miniPet" : "mascot"} pet-${pet}`}
      aria-label={`投喂${small ? "左上角" : "概览"}${pets[pet]}`}
      onClick={feed}
      onDoubleClick={(e) => e.preventDefault()}
      data-phase={eating ? "eating" : frame === 6 ? "full" : "idle"}
      style={{ "--bite": `${period}ms` } as React.CSSProperties}
    >
      <span className="petBody" key={meal.id} aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <img
            key={i}
            src={sprite(pet, i)}
            draggable={false}
            alt=""
            style={{ visibility: frame === i ? "visible" : "hidden" }}
          />
        ))}
      </span>
      {!small && (
        <span className="snacks" key={`food${meal.id}`} aria-hidden="true">
          {[0, 1, 2].map((n) => {
            const progress = eating
              ? Math.min(1, Math.max(0, (step - framesPerBite * n) / 3))
              : 0;
            if (progress === 1 || frame === 6) return null;
            return (
              <em
                key={n}
                style={
                  { "--n": n, "--travel": progress } as React.CSSProperties
                }
              >
                T
              </em>
            );
          })}
        </span>
      )}
      {meal.combo > 0 && (
        <span
          key={`pop${meal.id}-${frame === 6}`}
          className="burp"
          aria-hidden="true"
        >
          {frame === 6
            ? "嗝～"
            : small
              ? "♥"
              : meal.combo === 2
                ? "再来！"
                : full
                  ? "吃不下啦！"
                  : bites[pet]}
        </span>
      )}
    </button>
  );
}
