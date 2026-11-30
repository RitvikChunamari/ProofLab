import {
  useCallback,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

interface SliderStoreState {
  value: number;
  isDragging: boolean;
}

class CompareSliderStore {
  private state: SliderStoreState;
  private listeners = new Set<() => void>();

  constructor(initialValue: number) {
    this.state = { value: initialValue, isDragging: false };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.state;

  setValue(next: number) {
    const clamped = Math.max(0, Math.min(100, next));
    if (clamped === this.state.value) return;
    this.state = { ...this.state, value: clamped };
    this.emit();
  }

  setDragging(isDragging: boolean) {
    if (isDragging === this.state.isDragging) return;
    this.state = { ...this.state, isDragging };
    this.emit();
  }

  private emit() {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export interface ClaimEvidenceCompareProps {
  defaultValue?: number;
}

/**
 * Accessible A/B visual comparator adapted from the MIT DiceUI external-store clipPath pattern.
 * Explains ProofLab's two visual archetypes interactively without spoiling blinded experiment
 * identifiers or inventing usability outcomes.
 */
export function ClaimEvidenceCompare({
  defaultValue = 52,
}: ClaimEvidenceCompareProps) {
  const storeRef = useRef<CompareSliderStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new CompareSliderStore(defaultValue);
  }
  const store = storeRef.current;

  const { value, isDragging } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const rounded = Math.round(value);
  const utilityShare = 100 - rounded;

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      store.setValue(pct);
    },
    [store],
  );

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    store.setDragging(true);
    updateFromClientX(event.clientX);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!store.getSnapshot().isDragging) return;
    updateFromClientX(event.clientX);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!store.getSnapshot().isDragging) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    store.setDragging(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 15 : 5;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        store.setValue(store.getSnapshot().value - step);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        store.setValue(store.getSnapshot().value + step);
        break;
      case 'PageDown':
        event.preventDefault();
        store.setValue(store.getSnapshot().value - 15);
        break;
      case 'PageUp':
        event.preventDefault();
        store.setValue(store.getSnapshot().value + 15);
        break;
      case 'Home':
        event.preventDefault();
        store.setValue(0);
        break;
      case 'End':
        event.preventDefault();
        store.setValue(100);
        break;
      default:
        break;
    }
  }

  return (
    <div
      className="pl-compare-module"
      data-testid="landing-compare-showcase"
    >
      <div className="pl-compare-topbar">
        <span className="pl-compare-notice">
          Interactive Preview · Not the Timed Test
        </span>
        <span className="pl-compare-readout pl-mono-num" aria-hidden="true">
          Flashy {rounded}% / Clear {utilityShare}%
        </span>
      </div>

      <div
        ref={stageRef}
        className="pl-compare-stage"
        data-dragging={isDragging ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Right / Base Layer: Clear Design */}
        <div
          className="pl-compare-pane pl-compare-pane-utility"
          aria-hidden="true"
        >
          <div className="pl-preview-sheet pl-preview-sheet-utility">
            <div className="pl-preview-chrome-bar pl-preview-chrome-light">
              <span className="pl-preview-meta pl-mono-num">
                OPTION B · CLEAR &amp; DIRECT
              </span>
              <span className="pl-preview-tag pl-preview-tag-light">
                Clear Design
              </span>
            </div>

            <div className="pl-preview-utility-grid">
              <div className="pl-preview-utility-spec">
                <p className="pl-preview-utility-title">
                  Single-Origin Coffee — Order Details
                </p>
                <div className="pl-preview-spec-rows">
                  <div className="pl-preview-spec-row">
                    <span>Bag Size</span>
                    <span className="pl-mono-num">250g</span>
                  </div>
                  <div className="pl-preview-spec-row">
                    <span>Coffee Type</span>
                    <span className="pl-mono-num">Whole Bean</span>
                  </div>
                  <div className="pl-preview-spec-row">
                    <span>Purchase Type</span>
                    <span className="pl-mono-num">One-Time Order</span>
                  </div>
                </div>
              </div>

              <div className="pl-preview-utility-action-col">
                <span className="pl-preview-price pl-mono-num">Simple Checkout</span>
                <span className="pl-preview-fake-cta pl-preview-fake-cta-utility">
                  Buy 1 Bag Now
                </span>
                <span className="pl-preview-helper">
                  Clear button · Easy to find
                </span>
              </div>
            </div>

            <div className="pl-preview-annotations pl-preview-annotations-light">
              <span className="pl-preview-chip pl-preview-chip-light">
                One obvious main button
              </span>
              <span className="pl-preview-chip pl-preview-chip-light">
                No distracting links
              </span>
              <span className="pl-preview-chip pl-preview-chip-light">
                Clear one-time price
              </span>
            </div>
          </div>
        </div>

        {/* Left / Clipped Overlay Layer: Flashy Design */}
        <div
          className="pl-compare-pane pl-compare-pane-spectacle"
          style={{ clipPath: `inset(0 ${100 - value}% 0 0)` }}
          aria-hidden="true"
        >
          <div className="pl-preview-sheet pl-preview-sheet-spectacle">
            <div className="pl-preview-chrome-bar pl-preview-chrome-dark">
              <span className="pl-preview-tag pl-preview-tag-dark">
                Flashy Design
              </span>
              <span className="pl-preview-meta pl-preview-meta-dark pl-mono-num">
                OPTION A · HEAVY VISUALS
              </span>
            </div>

            <div className="pl-preview-spectacle-body">
              <div className="pl-preview-decoy-chips">
                <span className="pl-preview-ornament">Reserve Harvest</span>
                <span className="pl-preview-ornament">Small Batch</span>
                <span className="pl-preview-ornament">Elevation Index</span>
              </div>

              <p className="pl-preview-spectacle-title">
                Awaken the Sensory Morning Ceremony
              </p>

              <div className="pl-preview-spectacle-actions">
                <span className="pl-preview-fake-cta pl-preview-fake-cta-gold">
                  Explore Signature Ritual
                </span>
                <span className="pl-preview-fake-cta pl-preview-fake-cta-outline">
                  Join Monthly Reserve Club
                </span>
              </div>

              <span className="pl-preview-muted-footnote">
                Single-bag order link hidden below
              </span>
            </div>

            <div className="pl-preview-annotations pl-preview-annotations-dark">
              <span className="pl-preview-chip pl-preview-chip-dark">
                Too many competing buttons
              </span>
              <span className="pl-preview-chip pl-preview-chip-dark">
                Confusing button names
              </span>
              <span className="pl-preview-chip pl-preview-chip-dark">
                Extra decorative badges
              </span>
            </div>
          </div>
        </div>

        {/* Accessible Divider Rail & 44x44 Tactile Slider Handle */}
        <div
          className="pl-compare-divider"
          style={{ left: `${value}%` }}
          aria-hidden="true"
        />
        <div
          role="slider"
          tabIndex={0}
          className="pl-compare-handle"
          style={{ '--pl-compare-pos': `${value}%` } as CSSProperties}
          aria-label="Compare Flashy Design and Clear Design"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rounded}
          aria-valuetext={`${rounded}% Flashy Design, ${utilityShare}% Clear Design`}
          onKeyDown={handleKeyDown}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M6.5 5L3 9L6.5 13M11.5 5L15 9L11.5 13"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      <div className="pl-compare-footnote">
        <p className="pl-compare-footnote-copy">
          Just a visual preview — ProofLab never guesses winners ahead of time.
          Try the live test above to measure real time and click accuracy.
        </p>
        <span className="pl-compare-hint pl-mono-num">
          Drag slider or press ← / →
        </span>
      </div>
    </div>
  );
}
