import { useEffect, useId, useRef, useState } from 'react';

export interface LuminousTopographyProps {
  /** Disables subtle contour drift and pointer illumination when reduced motion is enabled. */
  reducedMotion?: boolean;
}

const MAJOR_CONTOURS: ReadonlyArray<string> = [
  'M -60 112 C 180 62, 390 156, 650 110 C 890 66, 1130 18, 1500 84',
  'M -60 228 C 210 176, 440 278, 720 218 C 980 162, 1185 104, 1500 178',
  'M -60 356 C 240 296, 480 412, 770 342 C 1030 278, 1230 212, 1500 292',
  'M -60 494 C 260 434, 520 546, 820 472 C 1075 408, 1265 344, 1500 422',
  'M -60 634 C 290 578, 560 676, 860 606 C 1110 548, 1290 486, 1500 562',
];

const MINOR_CONTOURS: ReadonlyArray<string> = [
  'M -60 56 C 170 22, 365 98, 610 56 C 855 14, 1110 -12, 1500 32',
  'M -60 170 C 195 118, 415 218, 685 164 C 935 114, 1158 60, 1500 132',
  'M -60 292 C 225 236, 460 344, 745 280 C 1005 220, 1208 158, 1500 236',
  'M -60 424 C 250 365, 500 478, 795 406 C 1052 342, 1248 278, 1500 358',
  'M -60 564 C 275 506, 540 612, 840 538 C 1092 478, 1278 416, 1500 492',
];

const LUMINOUS_ARCS: ReadonlyArray<string> = [
  'M 420 144 C 660 98, 920 42, 1480 124',
  'M 520 398 C 780 332, 1060 248, 1480 326',
];

/**
 * Adapted MIT topographic architectural paper backdrop for ProofLab's landing hero.
 * Strictly non-interactive, masked behind hero typography, paused offscreen or on hidden tabs,
 * and rendered statically under prefers-reduced-motion or the ProofLab reduced-motion toggle.
 */
export function LuminousTopography({
  reducedMotion = false,
}: LuminousTopographyProps) {
  const maskId = useId();
  const glowId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [isTabActive, setIsTabActive] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { threshold: 0.02 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }

    function handleVisibility() {
      setIsTabActive(document.visibilityState === 'visible');
    }

    document.addEventListener('visibilitychange', handleVisibility);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    const host = el?.parentElement;
    if (!el || !host || reducedMotion) {
      return;
    }

    const canHover =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover)').matches;
    if (!canHover) {
      return;
    }

    let rafId = 0;

    function handlePointerMove(event: PointerEvent) {
      if (!host || !el) return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const xPct = Math.max(
        0,
        Math.min(100, ((event.clientX - rect.left) / rect.width) * 100),
      );
      const yPct = Math.max(
        0,
        Math.min(100, ((event.clientY - rect.top) / rect.height) * 100),
      );

      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        el.style.setProperty('--lt-cx', `${xPct.toFixed(1)}%`);
        el.style.setProperty('--lt-cy', `${yPct.toFixed(1)}%`);
      });
    }

    host.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      host.removeEventListener('pointermove', handlePointerMove);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [reducedMotion]);

  const paused = reducedMotion || !isVisible || !isTabActive;

  return (
    <div
      ref={containerRef}
      className="pl-topo-layer"
      data-paused={paused ? 'true' : 'false'}
      aria-hidden="true"
    >
      <div className="pl-topo-light-sheen" />
      <svg
        className="pl-topo-svg"
        viewBox="0 0 1440 700"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <radialGradient id={glowId} cx="30%" cy="46%" r="54%">
            <stop offset="0%" stopColor="black" stopOpacity="0.82" />
            <stop offset="52%" stopColor="black" stopOpacity="0.46" />
            <stop offset="100%" stopColor="white" stopOpacity="1" />
          </radialGradient>
          <mask id={maskId}>
            <rect width="1440" height="700" fill="white" />
            <ellipse
              cx="420"
              cy="320"
              rx="520"
              ry="290"
              fill={`url(#${glowId})`}
            />
          </mask>
        </defs>

        <g mask={`url(#${maskId})`}>
          {MINOR_CONTOURS.map((d, idx) => (
            <path
              key={`minor-${idx}`}
              d={d}
              className="pl-topo-path pl-topo-path-minor"
            />
          ))}
          {MAJOR_CONTOURS.map((d, idx) => (
            <path
              key={`major-${idx}`}
              d={d}
              className="pl-topo-path pl-topo-path-major"
            />
          ))}
          {LUMINOUS_ARCS.map((d, idx) => (
            <path
              key={`arc-${idx}`}
              d={d}
              className={`pl-topo-path pl-topo-path-luminous pl-topo-arc-${idx + 1}`}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
