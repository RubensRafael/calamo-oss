"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const HERO_TEXT = "Calamo";
const BASE_W = 480;
const BASE_H = 220;

const animationConfig = {
  fadeInMs: 1100,
  letterStartMs: 1250,
  letterStaggerMs: 150,
  penSlideMs: 950,
  floatStartMs: 2200,
} as const;

type BgPreset = "black" | "white" | "dark";

const BG_PRESETS: Record<BgPreset, { bg: string; fg: string; circleContrast: string; circleBg: string; label: string }> = {
  black: { bg: "#000000", fg: "#ffffff", circleContrast: "#ffffff", circleBg: "#000000", label: "Black" },
  white: { bg: "#ffffff", fg: "#000000", circleContrast: "#000000", circleBg: "#ffffff", label: "White" },
  dark: { bg: "#0a0a0a", fg: "#f5f5f5", circleContrast: "#f5f5f5", circleBg: "#0a0a0a", label: "Near-black" },
};

function AnimationScene({ preset }: { preset: BgPreset }) {
  const circle1Ref = useRef<HTMLDivElement>(null);
  const colors = BG_PRESETS[preset];

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        width: BASE_W,
        height: BASE_H,
        borderRadius: "1rem",
        background: colors.bg,
      }}
    >
      <div
        ref={circle1Ref}
        onAnimationEnd={() => {
          if (circle1Ref.current) circle1Ref.current.style.display = "none";
        }}
        style={{
          position: "absolute",
          width: 600,
          height: 600,
          top: "50%",
          left: "50%",
          marginTop: -300,
          marginLeft: -300,
          borderRadius: "50%",
          background: colors.circleContrast,
          animation: "circleExpand 1.0s ease-in-out forwards",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 600,
          height: 600,
          top: "50%",
          left: "50%",
          marginTop: -300,
          marginLeft: -300,
          borderRadius: "50%",
          background: colors.circleBg,
          zIndex: 1,
          animation: "circleExpand 0.85s ease-in-out 0.55s both",
        }}
      />
      <div style={{ position: "relative", zIndex: 10, display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            fontWeight: 600,
            letterSpacing: "-0.025em",
            color: colors.fg,
            fontSize: "2.75rem",
            fontFamily: "Inter, sans-serif",
          }}
        >
          {HERO_TEXT.split("").map((letter, index) => (
            <span
              key={index}
              style={{
                display: "inline-block",
                animation: "letterReveal 0.05s ease-out both",
                animationDelay: `${animationConfig.letterStartMs + index * animationConfig.letterStaggerMs}ms`,
              }}
            >
              {letter}
            </span>
          ))}
        </div>
        <div
          style={{
            animation: `heroFadeIn 0.5s ease-out ${animationConfig.fadeInMs}ms both, penSlide ${animationConfig.penSlideMs}ms ease-out ${animationConfig.letterStartMs}ms both`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/calamo-icon.png"
            alt="Calamo"
            style={{
              height: "2.5rem",
              width: "auto",
              animation: `heroFloat 3s ease-in-out ${animationConfig.floatStartMs}ms infinite`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 6;
const ZOOM_STEP = 0.25;

function clampZoom(value: number) {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value / ZOOM_STEP) * ZOOM_STEP));
}

function fillZoom() {
  const scaleX = window.innerWidth / BASE_W;
  const scaleY = window.innerHeight / BASE_H;
  return clampZoom(Math.min(scaleX, scaleY) * 0.95);
}

const CTRL_BTN: React.CSSProperties = {
  padding: "4px 10px",
  borderRadius: 6,
  border: "1px solid transparent",
  background: "transparent",
  color: "#fff",
  fontSize: 12,
  cursor: "pointer",
  fontFamily: "inherit",
  lineHeight: 1.4,
};
const CTRL_BTN_ACTIVE: React.CSSProperties = {
  ...CTRL_BTN,
  border: "1px solid rgba(255,255,255,0.5)",
  background: "rgba(255,255,255,0.15)",
};
const DIVIDER: React.CSSProperties = { width: 1, height: 16, background: "rgba(255,255,255,0.2)", margin: "0 4px" };

export default function AnimationExport() {
  const [animKey, setAnimKey] = useState(0);
  const [preset, setPreset] = useState<BgPreset>("black");
  const [zoom, setZoom] = useState(2);
  const [uiVisible, setUiVisible] = useState(true);

  const replay = useCallback(() => setAnimKey((k) => k + 1), []);
  const zoomIn = useCallback(() => setZoom((z) => clampZoom(z + ZOOM_STEP)), []);
  const zoomOut = useCallback(() => setZoom((z) => clampZoom(z - ZOOM_STEP)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "KeyR") { e.preventDefault(); replay(); return; }
      if (e.code === "KeyH") { setUiVisible((v) => !v); return; }
      if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomIn(); return; }
      if (e.key === "-") { e.preventDefault(); zoomOut(); return; }
      if (e.code === "KeyF") { setZoom(fillZoom()); return; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replay, zoomIn, zoomOut]);

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: BG_PRESETS[preset].bg,
        transition: "background 0.3s",
        overflow: "hidden",
      }}
    >
      {/* Wrapper that occupies the scaled footprint so the centering flex works */}
      <div style={{ width: BASE_W * zoom, height: BASE_H * zoom, flexShrink: 0 }}>
        <div style={{ transform: `scale(${zoom})`, transformOrigin: "top left", width: BASE_W, height: BASE_H }}>
          <AnimationScene key={animKey} preset={preset} />
        </div>
      </div>

      {uiVisible && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: "rgba(0,0,0,0.65)",
            backdropFilter: "blur(8px)",
            borderRadius: 10,
            padding: "8px 14px",
            color: "#fff",
            fontSize: 12,
            fontFamily: "Inter, sans-serif",
            userSelect: "none",
            whiteSpace: "nowrap",
          }}
        >
          {/* Background */}
          {(Object.keys(BG_PRESETS) as BgPreset[]).map((key) => (
            <button key={key} onClick={() => setPreset(key)} style={preset === key ? CTRL_BTN_ACTIVE : CTRL_BTN}>
              {BG_PRESETS[key].label}
            </button>
          ))}

          <div style={DIVIDER} />

          {/* Zoom */}
          <button onClick={zoomOut} style={CTRL_BTN}>−</button>
          <input
            type="range"
            min={ZOOM_MIN}
            max={ZOOM_MAX}
            step={ZOOM_STEP}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            style={{ width: 100, accentColor: "#05df72", cursor: "pointer" }}
          />
          <button onClick={zoomIn} style={CTRL_BTN}>+</button>
          <span style={{ color: "rgba(255,255,255,0.7)", minWidth: 36, textAlign: "center" }}>{zoom}×</span>
          <button onClick={() => setZoom(fillZoom())} style={CTRL_BTN}>Fill (F)</button>

          <div style={DIVIDER} />

          {/* Replay */}
          <button
            onClick={replay}
            style={{ ...CTRL_BTN, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.1)" }}
          >
            Replay (R)
          </button>
          <span style={{ color: "rgba(255,255,255,0.35)", marginLeft: 6 }}>H hide</span>
        </div>
      )}
    </div>
  );
}
