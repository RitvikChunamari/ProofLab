export interface PrecisionMetricValueProps {
  /** Exact formatted value (e.g. "12.40s", "66.7% (2/3)", "3", "—"). Never distorted or rounded. */
  value: string | number;
  /** Key identifying the underlying measurement source (e.g. sessionId) so genuine switches settle crisply. */
  transitionKey?: string;
  className?: string;
}

/**
 * Precision numeric readout inspired by @builduilabs/animated-counter (MIT) without
 * framer-motion or deceptive counting from 0. Keeps the exact formatted string as one
 * unbroken DOM text node for screen-reader natural pronunciation and exact test matching,
 * while settling vertically through an overflow clip mask on genuine data arrival or
 * session switches (0ms under reduced motion).
 */
export function PrecisionMetricValue({
  value,
  transitionKey,
  className = '',
}: PrecisionMetricValueProps) {
  const formatted = String(value);
  const isPlaceholder = formatted === '—' || formatted.trim().length === 0;

  if (isPlaceholder) {
    return (
      <span
        className={`pl-precision-value pl-precision-empty ${className}`.trim()}
      >
        {formatted}
      </span>
    );
  }

  return (
    <span className="pl-precision-mask">
      <span
        key={transitionKey ? `${transitionKey}-${formatted}` : formatted}
        className={`pl-precision-value pl-precision-animated ${className}`.trim()}
        data-precision-metric="true"
      >
        {formatted}
      </span>
    </span>
  );
}
