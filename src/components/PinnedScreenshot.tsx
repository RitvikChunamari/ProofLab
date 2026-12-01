import { useEffect, useState } from 'react';

export interface ScreenshotBoundingBoxPct {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export interface ScreenshotPinItem {
  id: string;
  pinNumber: number;
  title: string;
  severity: 'critical' | 'serious' | 'moderate' | 'minor' | 'info';
  boundingBox: ScreenshotBoundingBoxPct;
}

export interface PinnedScreenshotProps {
  src?: string;
  alt: string;
  caption: string;
  subcaption?: string;
  pins: ScreenshotPinItem[];
  activePinId: string | null;
  onSelectPin: (pinId: string) => void;
}

function pinSeverityClass(severity: ScreenshotPinItem['severity']): string {
  if (severity === 'critical' || severity === 'serious') {
    return 'pl-shot-pin-error';
  }
  if (severity === 'moderate') {
    return 'pl-shot-pin-warning';
  }
  return 'pl-shot-pin-accent';
}

export function PinnedScreenshot({
  src,
  alt,
  caption,
  subcaption,
  pins,
  activePinId,
  onSelectPin,
}: PinnedScreenshotProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  const canRenderImg = Boolean(src) && !imageFailed;
  const activePin = pins.find((p) => p.id === activePinId) ?? null;

  return (
    <figure className="pl-audit-shot-figure pl-pinned-shot-figure">
      <figcaption className="pl-audit-shot-caption">
        <span>{caption}</span>
        <span>
          {pins.length > 0
            ? `${pins.length} Interactive Pin${pins.length === 1 ? '' : 's'}`
            : subcaption ?? (canRenderImg ? 'Live Screenshot' : 'Preview Unavailable')}
        </span>
      </figcaption>

      {canRenderImg && src ? (
        <div className="pl-pinned-stage">
          <img
            src={src}
            alt={alt}
            className="pl-audit-shot-img"
            loading="lazy"
            onError={() => setImageFailed(true)}
          />

          {activePin && (
            <div
              className="pl-pinned-highlight-box"
              style={{
                left: `${activePin.boundingBox.xPct}%`,
                top: `${activePin.boundingBox.yPct}%`,
                width: `${activePin.boundingBox.wPct}%`,
                height: `${activePin.boundingBox.hPct}%`,
              }}
              aria-hidden="true"
            />
          )}

          {pins.map((pin) => {
            const isSelected = pin.id === activePinId;
            return (
              <button
                key={pin.id}
                type="button"
                className={`pl-shot-pin ${pinSeverityClass(pin.severity)} ${isSelected ? 'is-active' : ''}`}
                style={{
                  left: `${pin.boundingBox.xPct}%`,
                  top: `${pin.boundingBox.yPct}%`,
                }}
                aria-label={`Issue pin ${pin.pinNumber}: ${pin.title}`}
                aria-pressed={isSelected}
                data-testid={`screenshot-pin-${pin.pinNumber}`}
                onClick={() => onSelectPin(pin.id)}
              >
                {pin.pinNumber}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="pl-audit-shot-path-frame">
          <span className="pl-audit-shot-path-label">
            {subcaption ??
              'Full screenshot pins render when running locally (`npx prooflab dashboard`).'}
          </span>
        </div>
      )}
    </figure>
  );
}
