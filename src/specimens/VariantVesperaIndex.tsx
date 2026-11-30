import { useState } from 'react';

export interface VariantVesperaIndexProps {
  isInteractive?: boolean;
}

export function VariantVesperaIndex({
  isInteractive = true,
}: VariantVesperaIndexProps) {
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <article
      className="specimen-vespera-index"
      aria-label="Vespera Index coffee specification sheet"
    >
      <header className="vespera-header">
        <p className="vespera-eyebrow">VESPERA INDEX · LOT ET-04</p>
        <h2 className="vespera-title">Ethiopian Yirgacheffe</h2>
        <p className="vespera-subtitle">
          Single-Origin Espresso · Washed Heirloom · Bergamot &amp; Honey
        </p>
      </header>

      <dl className="vespera-spec-grid" aria-label="Product specifications">
        <div className="vespera-spec-item">
          <dt className="vespera-spec-term">Origin</dt>
          <dd className="vespera-spec-value">Yirgacheffe, Ethiopia</dd>
        </div>
        <div className="vespera-spec-item">
          <dt className="vespera-spec-term">Grind</dt>
          <dd className="vespera-spec-value">Whole Bean</dd>
        </div>
        <div className="vespera-spec-item">
          <dt className="vespera-spec-term">Weight</dt>
          <dd className="vespera-spec-value">250g</dd>
        </div>
        <div className="vespera-spec-item">
          <dt className="vespera-spec-term">Roast</dt>
          <dd className="vespera-spec-value">Light-Medium</dd>
        </div>
      </dl>

      <section
        className="vespera-purchase-box"
        aria-label="Selected purchase option"
      >
        <div className="vespera-purchase-summary">
          <span className="vespera-purchase-label">Purchase Type</span>
          <strong className="vespera-purchase-value">
            One-time purchase — $22
          </strong>
          <span className="vespera-purchase-note">
            Single 250g bag · No recurring subscription
          </span>
        </div>

        <button
          type="button"
          className="vespera-primary-cta"
          disabled={!isInteractive}
          data-prooflab-target="primary-goal"
        >
          Order 1× 250g Bag — $22
        </button>

        <div className="vespera-secondary-row">
          <button
            type="button"
            className="vespera-secondary-link"
            disabled={!isInteractive}
            onClick={() =>
              setNotice(
                'Monthly subscription plans ($19/mo) are separate from single-bag orders.',
              )
            }
            data-prooflab-distractor="subscription-plan-link"
            data-prooflab-label="View monthly subscription plans"
            data-prooflab-reason="Secondary subscription navigation"
          >
            View monthly subscription plans ($19/mo)
          </button>
        </div>

        {notice ? (
          <p className="vespera-inline-notice" role="status" aria-live="polite">
            {notice}
          </p>
        ) : null}
      </section>
    </article>
  );
}
