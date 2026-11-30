import '../styles/results.css';
import type { StorageHealthStatus } from '../domain/types';

export interface StorageBannerProps {
  status: StorageHealthStatus;
  dismissed?: boolean;
  onResetStorage: () => void;
  onDismiss: () => void;
}

/**
 * Surfaces honest browser storage recovery or memory-fallback notices without crashing or hiding data risk.
 */
export function StorageBanner({
  status,
  dismissed = false,
  onResetStorage,
  onDismiss,
}: StorageBannerProps) {
  if (status === 'persistent_ok' || dismissed) {
    return null;
  }

  const isCorrupted = status === 'corrupted_recovered';

  return (
    <div role="status" className="pl-storage-banner pl-storage-banner-warning">
      <div className="pl-storage-banner-lead">
        <svg
          className="pl-storage-banner-icon"
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M9 2.25L16.2 14.75H1.8L9 2.25Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M9 7V10.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="9" cy="12.9" r="0.85" fill="currentColor" />
        </svg>
        <div className="pl-storage-banner-copy">
          <span className="pl-storage-banner-tag">
            {isCorrupted ? 'Storage Recovery' : 'Memory Fallback'}
          </span>
          <p className="pl-storage-banner-text">
            {isCorrupted
              ? 'Saved local results were unreadable and could not be loaded. Starting with a clean session ledger.'
              : 'Browser storage is unavailable. Your results are stored in memory for this session only and will clear when you close this tab.'}
          </p>
        </div>
      </div>

      <div className="pl-storage-banner-actions">
        {isCorrupted && (
          <button
            type="button"
            className="pl-btn pl-btn-secondary"
            onClick={onResetStorage}
          >
            Clear Corrupted Data
          </button>
        )}
        <button
          type="button"
          className="pl-btn pl-btn-ghost"
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
