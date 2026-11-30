import { useEffect, useId, useRef, type RefObject } from 'react';
import '../styles/runner.css';

export interface AbandonDialogProps {
  isOpen?: boolean;
  blindedLabel: 'Interface 01' | 'Interface 02';
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Accessible Swiss modal confirmation dialog trapping keyboard focus between Resume and Confirm
 * and restoring focus to the triggering Abandon Task button upon cancellation.
 */
export function AbandonDialog({
  isOpen = true,
  blindedLabel,
  returnFocusRef,
  onCancel,
  onConfirm,
}: AbandonDialogProps) {
  const headingId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const resumeButtonRef = useRef<HTMLButtonElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  const wasOpenRef = useRef(false);
  onCancelRef.current = onCancel;

  function handleCancel() {
    onCancelRef.current();
    returnFocusRef.current?.focus();
  }

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        returnFocusRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    resumeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancelRef.current();
        returnFocusRef.current?.focus();
        return;
      }

      if (event.key === 'Tab') {
        const resumeBtn = resumeButtonRef.current;
        const confirmBtn = confirmButtonRef.current;
        if (!resumeBtn || !confirmBtn) {
          return;
        }

        const active = document.activeElement;
        if (event.shiftKey) {
          if (
            active === resumeBtn ||
            !dialogRef.current?.contains(active)
          ) {
            event.preventDefault();
            confirmBtn.focus();
          } else if (active === confirmBtn) {
            event.preventDefault();
            resumeBtn.focus();
          }
        } else {
          if (
            active === confirmBtn ||
            !dialogRef.current?.contains(active)
          ) {
            event.preventDefault();
            resumeBtn.focus();
          } else if (active === resumeBtn) {
            event.preventDefault();
            confirmBtn.focus();
          }
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, returnFocusRef]);

  if (!isOpen) {
    return null;
  }

  return (
    <div className="pl-dialog-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={descriptionId}
        className="pl-dialog"
      >
        <div className="pl-dialog-header">
          <svg
            className="pl-dialog-icon"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <circle
              cx="10"
              cy="10"
              r="8"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <path
              d="M10 6.2V10.6"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="10" cy="13.8" r="0.9" fill="currentColor" />
          </svg>
          <h2 id={headingId} className="pl-dialog-title">
            Skip this website?
          </h2>
        </div>

        <p id={descriptionId} className="pl-dialog-desc">
          We&apos;ll save {blindedLabel} as unfinished and take you right to the
          next step.
        </p>

        <div className="pl-dialog-actions">
          <button
            ref={resumeButtonRef}
            type="button"
            className="pl-btn pl-btn-secondary"
            onClick={handleCancel}
          >
            Keep trying
          </button>

          <button
            ref={confirmButtonRef}
            type="button"
            className="pl-btn pl-btn-danger"
            onClick={onConfirm}
          >
            Yes, skip it
          </button>
        </div>
      </div>
    </div>
  );
}
