import React, { useEffect, useRef } from "react";
import { speechEngine } from "../utils/audioEngine";
import { liveClient } from "../utils/liveSession";

interface SynterviewOrbProps {
  mode: "idle" | "speaking" | "listening" | "thinking";
  micLevel?: number;
  size?: number;
}

export const SynterviewOrb: React.FC<SynterviewOrbProps> = ({
  mode,
  micLevel = 0,
  size = 188,
}) => {
  const sphereRef = useRef<HTMLDivElement | null>(null);
  const innerRingRef = useRef<HTMLDivElement | null>(null);
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const micRef = useRef(micLevel);

  useEffect(() => {
    micRef.current = micLevel;
  }, [micLevel]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    let smoothed = 0;

    const animate = () => {
      const targetEnergy =
        mode === "speaking"
          ? Math.max(liveClient.getNormalizedOutputEnergy(), speechEngine.getNormalizedEnergy())
          : mode === "listening"
            ? Math.min(1, micRef.current * 2.8)
            : mode === "thinking"
              ? 0.2
              : 0;

      smoothed += (targetEnergy - smoothed) * 0.2;

      if (sphereRef.current) {
        const scale = 1 + smoothed * 0.095;
        sphereRef.current.style.transform = `scale(${scale.toFixed(4)})`;
      }
      if (innerRingRef.current) {
        const scale = 1 + smoothed * 0.13;
        innerRingRef.current.style.transform = `scale(${scale.toFixed(4)})`;
        innerRingRef.current.style.opacity = String(0.32 + smoothed * 0.58);
      }
      if (outerRingRef.current) {
        const scale = 1 + smoothed * 0.18;
        outerRingRef.current.style.transform = `scale(${scale.toFixed(4)})`;
        outerRingRef.current.style.opacity = String(0.18 + smoothed * 0.44);
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode]);

  const outerSize = size + 106;
  const innerSize = size + 46;

  return (
    <div
      className="relative flex items-center justify-center select-none"
      style={{ width: `${outerSize}px`, height: `${outerSize}px` }}
      aria-hidden="true"
    >
      <div
        className={`pointer-events-none absolute rounded-full transition-opacity duration-300 ${
          mode === "speaking"
            ? "opacity-95"
            : mode === "listening"
              ? "opacity-80"
              : "opacity-50"
        }`}
        style={{
          width: `${outerSize * 0.92}px`,
          height: `${outerSize * 0.92}px`,
          background:
            "radial-gradient(circle, rgba(214, 155, 92, 0.24) 0%, rgba(156, 100, 50, 0.08) 46%, rgba(13, 11, 9, 0) 74%)",
        }}
      />

      <div
        ref={outerRingRef}
        className={`pointer-events-none absolute rounded-full border transition-colors duration-300 ${
          mode === "listening" ? "border-[#E6BE8A]/40" : "border-[#C48F52]/20"
        } ${mode === "idle" ? "orb-ring-breathe-slow" : ""}`}
        style={{ width: `${outerSize}px`, height: `${outerSize}px` }}
      />

      <div
        ref={innerRingRef}
        className={`pointer-events-none absolute rounded-full border transition-colors duration-300 ${
          mode === "speaking"
            ? "border-[#E6BE8A]/70"
            : mode === "listening"
              ? "border-[#E6BE8A]/55"
              : "border-[#C48F52]/32"
        } ${mode === "idle" ? "orb-ring-breathe" : ""}`}
        style={{ width: `${innerSize}px`, height: `${innerSize}px` }}
      />

      <div
        ref={sphereRef}
        className="synterview-orb-sphere relative rounded-full transition-[box-shadow] duration-200"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          boxShadow:
            mode === "speaking"
              ? "inset -18px -22px 44px rgba(32, 16, 6, 0.68), inset 14px 12px 34px rgba(255, 244, 219, 0.58), 0 0 92px rgba(226, 173, 108, 0.38)"
              : mode === "listening"
                ? "inset -18px -22px 44px rgba(32, 16, 6, 0.72), inset 14px 12px 32px rgba(255, 244, 219, 0.48), 0 0 76px rgba(214, 155, 92, 0.28)"
                : undefined,
        }}
      />
    </div>
  );
};
