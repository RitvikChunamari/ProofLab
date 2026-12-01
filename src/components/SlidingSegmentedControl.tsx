import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  badge?: string | number;
  panelId?: string;
}

export interface SlidingSegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (nextValue: T) => void;
  ariaLabel: string;
  /**
   * 'toggle' renders role="group" with aria-pressed buttons (ideal for Comparative Attribution Lens).
   * 'tabs' renders WAI-ARIA role="tablist" with role="tab", aria-selected, and arrow-key roving focus.
   */
  mode?: 'toggle' | 'tabs';
  variant?: 'pill' | 'underline';
  className?: string;
  idPrefix?: string;
}

interface IndicatorMetrics {
  offsetX: number;
  width: number;
  scaleX: number;
  ready: boolean;
}

/**
 * Native Swiss segmented/tab bar inspired by @kuratlielia/tabs (MIT) without Framer Motion
 * or Radix bloat. Glides an indicator strictly via GPU-composited transform (translateX + scaleX),
 * handles narrow-viewport overflow gracefully, and collapses transitions to 0ms under reduced motion.
 */
export function SlidingSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  mode = 'toggle',
  variant = 'pill',
  className = '',
  idPrefix = 'pl-seg',
}: SlidingSegmentedControlProps<T>) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [indicator, setIndicator] = useState<IndicatorMetrics>({
    offsetX: 0,
    width: 0,
    scaleX: 0,
    ready: false,
  });
  const [overflowState, setOverflowState] = useState({
    left: false,
    right: false,
  });

  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const measureGeometry = useCallback(() => {
    const track = trackRef.current;
    const activeButton = buttonRefs.current[activeIndex];
    const scroller = scrollerRef.current;

    if (track && activeButton) {
      const trackWidth = track.offsetWidth;
      const btnLeft = activeButton.offsetLeft;
      const btnWidth = activeButton.offsetWidth;
      if (trackWidth > 0 && btnWidth > 0) {
        setIndicator({
          offsetX: btnLeft,
          width: btnWidth,
          scaleX: Number((btnWidth / trackWidth).toFixed(4)),
          ready: true,
        });
      }
    }

    if (scroller) {
      const maxScroll = scroller.scrollWidth - scroller.clientWidth;
      setOverflowState({
        left: scroller.scrollLeft > 2,
        right: maxScroll - scroller.scrollLeft > 2,
      });
    }
  }, [activeIndex]);

  useLayoutEffect(() => {
    measureGeometry();
  }, [measureGeometry, options.length, value]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!track) {
      return;
    }

    let cancelled = false;
    const handleUpdate = () => {
      if (!cancelled) {
        measureGeometry();
      }
    };
    window.addEventListener('resize', handleUpdate);
    scroller?.addEventListener('scroll', handleUpdate, { passive: true });
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(handleUpdate);
    }

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleUpdate);
      observer.observe(track);
      if (scroller) {
        observer.observe(scroller);
      }
    }

    return () => {
      cancelled = true;
      window.removeEventListener('resize', handleUpdate);
      scroller?.removeEventListener('scroll', handleUpdate);
      observer?.disconnect();
    };
  }, [measureGeometry]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (mode !== 'tabs') {
      return;
    }

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % options.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetOption = options[nextIndex];
      if (targetOption) {
        onChange(targetOption.value);
        buttonRefs.current[nextIndex]?.focus();
      }
    }
  };

  return (
    <div
      className={`pl-seg-shell pl-seg-variant-${variant} ${className}`.trim()}
      data-overflow-left={overflowState.left ? 'true' : 'false'}
      data-overflow-right={overflowState.right ? 'true' : 'false'}
    >
      <div ref={scrollerRef} className="pl-seg-scroller">
        <div
          ref={trackRef}
          className="pl-seg-track"
          data-indicator-ready={indicator.ready ? 'true' : 'false'}
          role={mode === 'tabs' ? 'tablist' : 'group'}
          aria-label={ariaLabel}
        >
          {indicator.ready && (
            <span
              className="pl-seg-indicator"
              aria-hidden="true"
              style={
                variant === 'pill'
                  ? {
                      width: `${indicator.width}px`,
                      transform: `translateX(${indicator.offsetX}px)`,
                    }
                  : {
                      transform: `translateX(${indicator.offsetX}px) scaleX(${indicator.scaleX})`,
                    }
              }
            />
          )}

          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                ref={(el) => {
                  buttonRefs.current[index] = el;
                }}
                id={`${idPrefix}-${option.value}`}
                type="button"
                role={mode === 'tabs' ? 'tab' : undefined}
                aria-selected={mode === 'tabs' ? isSelected : undefined}
                aria-pressed={mode === 'toggle' ? isSelected : undefined}
                aria-controls={mode === 'tabs' ? option.panelId : undefined}
                tabIndex={mode === 'tabs' ? (isSelected ? 0 : -1) : undefined}
                className={`pl-seg-btn ${isSelected ? 'pl-seg-btn-active' : ''}`}
                onClick={() => onChange(option.value)}
                onKeyDown={(event) => handleKeyDown(event, index)}
              >
                <span className="pl-seg-btn-label">{option.label}</span>
                {option.badge !== undefined && (
                  <span className="pl-seg-btn-badge">{option.badge}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
