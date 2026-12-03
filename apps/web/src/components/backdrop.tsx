/**
 * The สนทนาม้าซิ่ง backdrop, cream: logo tiles drifting up, 30 px a second, as on the broadcast overlays.
 * One strip of tiles (1920x542, one repeat) moved with a transform, which the GPU does without repainting, so a
 * capture card or OBS keeps its frame rate. It starts from the clock, so every copy shows the tiles in step.
 */
import { useEffect, useRef } from "react";
import tile from "../assets/bg-tile-cream.webp";

const TILE_H = 542; // px, one vertical repeat of the tiles
const PERIOD_MS = 18067; // the time the tiles take to move up one repeat

export function Backdrop() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const a = ref.current?.animate([{ transform: "translateY(0)" }, { transform: `translateY(-${TILE_H}px)` }], { duration: PERIOD_MS, iterations: Infinity });
    if (a) a.currentTime = Date.now() % PERIOD_MS;
    return () => a?.cancel();
  }, []);
  return (
    <div aria-hidden="true" data-testid="backdrop" className="pointer-events-none absolute inset-0 z-[500] overflow-hidden bg-[#F8F0DB]">
      <div
        ref={ref}
        className="absolute inset-x-0 top-0 will-change-transform"
        style={{ height: `calc(100% + ${TILE_H}px)`, backgroundImage: `url(${tile})`, backgroundSize: `1920px ${TILE_H}px`, backgroundPosition: "center top", backgroundRepeat: "repeat" }}
      />
    </div>
  );
}
