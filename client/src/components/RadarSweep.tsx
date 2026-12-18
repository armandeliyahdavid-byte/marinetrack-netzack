import { useEffect, useRef, useState } from "react";
import { Pause, Play, Signal } from "lucide-react";

// Radar décoratif stable : rotation JavaScript explicite (requestAnimationFrame),
// 120 secondes par tour exactement (choix du commandant, 18/12/2026).
// L'ancienne animation CSS était coupée en silence par la règle globale
// prefers-reduced-motion (animation-duration: .01ms !important) et repartait
// à chaque re-rendu. Ici, l'angle est accumulé hors React (refs, aucun
// setState par image) : stable, sans saut, pause propre par bouton ou onglet masqué.
// Aucun faux navire : seuls les blips SAR réels passés en props sont affichés.

const RADAR_PERIOD_MS = 120_000; // 120 s / tour = 3°/seconde
const START_ANGLE = -48;

type RadarDetection = { id: string | number; status: string };

export default function RadarSweep({ detections }: { detections: RadarDetection[] }) {
  const lineRef = useRef<HTMLSpanElement>(null);
  const trailRef = useRef<HTMLSpanElement>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let angle = START_ANGLE;
    const tick = (now: number) => {
      const delta = Math.min(now - last, 250); // borne anti-saut après onglet masqué
      last = now;
      if (!pausedRef.current && !document.hidden) {
        angle = (angle + (delta / RADAR_PERIOD_MS) * 360) % 360;
        const transform = `rotate(${angle}deg)`;
        if (lineRef.current) lineRef.current.style.transform = transform;
        if (trailRef.current) trailRef.current.style.transform = transform;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const matched = detections.filter((d) => d.status === "matched").length;
  const ghosts = detections.length - matched;

  return (
    <div className="radar-sweep-card">
      <div className="radar-sweep-title">
        <span><Signal size={13} /> RADAR SWEEP</span>
        <b>
          <span className="radar-live-dot" /> {detections.length ? "DÉTECTIONS" : "EN ATTENTE"}
          <button
            type="button"
            className="radar-pause-btn"
            onClick={() => setPaused((v) => !v)}
            aria-label={paused ? "Relancer le balayage radar" : "Mettre le balayage radar en pause"}
            title={paused ? "Relancer le balayage (120 s/tour)" : "Pause du balayage"}
          >
            {paused ? <Play size={10} /> : <Pause size={10} />}
          </button>
        </b>
      </div>
      <div className="radar-scope">
        <span className="radar-crosshair horizontal" />
        <span className="radar-crosshair vertical" />
        <span className="radar-ring ring-one" />
        <span className="radar-ring ring-two" />
        <span className="radar-ring ring-three" />
        <span ref={trailRef} className="radar-sweep-trail" />
        <span ref={lineRef} className="radar-sweep-line" />
        {detections.slice(0, 8).map((detection, index) => (
          <i
            key={detection.id}
            className={`radar-blip ${detection.status === "matched" ? "matched" : "ghost"}`}
            style={{ transform: `rotate(${index * 47 + 18}deg) translateY(-${22 + (index % 3) * 12}px)` }}
          />
        ))}
      </div>
      <div className="radar-sweep-foot">
        <span>{matched} identifiés</span>
        <span>{ghosts} fantômes</span>
      </div>
    </div>
  );
}
