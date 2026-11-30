import { useState } from 'react';

export interface VariantAuraBrewProps {
  isInteractive?: boolean;
}

export function VariantAuraBrew({
  isInteractive = true,
}: VariantAuraBrewProps) {
  const [grind, setGrind] = useState<string>('Whole Bean');
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <article
      className="specimen-aura-brew"
      aria-label="Aura Brew coffee product showcase"
    >
      <header className="aura-hero">
        <p className="aura-eyebrow">AURA BREW · SENSORY EDITION</p>
        <h2 className="aura-title">Ethiopian Yirgacheffe</h2>
        <p className="aura-subtitle">
          Single-origin heirloom espresso · 250g · Whole Bean · Bergamot &amp;
          cacao notes
        </p>

        <div className="aura-badge-row" aria-label="Roast and sourcing notes">
          <span
            className="aura-badge-chip"
            data-prooflab-surface="roast-pill"
            data-prooflab-label="Roast Level 02"
            data-prooflab-reason="Decorative metadata badge visually resembles an interactive filter chip"
          >
            Roast Level 02
          </span>
          <span
            className="aura-badge-chip"
            data-prooflab-surface="direct-trade-pill"
            data-prooflab-label="Direct Trade"
            data-prooflab-reason="Decorative origin badge looks clickable without interactive affordance"
          >
            Direct Trade
          </span>
        </div>

        <div className="aura-hero-actions">
          <button
            type="button"
            className="aura-cta-ritual"
            disabled={!isInteractive}
            onClick={() =>
              setNotice(
                'Opens sensory tasting notes preview — does not place an order.',
              )
            }
            data-prooflab-distractor="poetic-ritual-cta"
            data-prooflab-label="Initiate Ritual"
            data-prooflab-reason="Poetic CTA label does not clarify purchase type or product"
          >
            Initiate Ritual
          </button>

          <button
            type="button"
            className="aura-cta-reserve"
            disabled={!isInteractive}
            onClick={() =>
              setNotice(
                'Opens Reserve Club membership preview — does not place a single-bag order.',
              )
            }
            data-prooflab-distractor="reserve-club-cta"
            data-prooflab-label="Unlock Reserve Club"
            data-prooflab-reason="Membership upsell mimics the primary checkout action"
          >
            Unlock Reserve Club
          </button>
        </div>
      </header>

      <section
        className="aura-subscription-panel"
        aria-label="Featured recurring plan"
      >
        <div className="aura-plan-header">
          <span className="aura-plan-tag">Selected Plan</span>
          <span className="aura-plan-price">$19 / month</span>
        </div>
        <h3 className="aura-plan-title">Auto-Delivery Espresso Ritual</h3>
        <p className="aura-plan-desc">
          Recurring 250g monthly dispatch · Save 15% automatically every 30 days.
        </p>
        <button
          type="button"
          className="aura-cta-subscribe"
          disabled={!isInteractive}
          onClick={() =>
            setNotice(
              'Selected recurring monthly subscription preview — does not place a one-time order.',
            )
          }
          data-prooflab-distractor="subscription-trap-cta"
          data-prooflab-label="Subscribe & Save"
          data-prooflab-reason="Pre-selected recurring subscription CTA competes with one-time purchase"
        >
          Subscribe &amp; Save
        </button>
      </section>

      {notice ? (
        <p className="aura-inline-notice" role="status" aria-live="polite">
          {notice}
        </p>
      ) : null}

      <div className="aura-config-row" data-prooflab-ignore="true">
        <label className="aura-config-label" htmlFor="aura-grind-select">
          Grind Selection (250g Bag)
        </label>
        <select
          id="aura-grind-select"
          className="aura-grind-select"
          value={grind}
          disabled={!isInteractive}
          onChange={(event) => setGrind(event.target.value)}
        >
          <option value="Whole Bean">Whole Bean</option>
          <option value="Espresso Fine">Espresso Fine</option>
          <option value="Pour Over">Pour Over</option>
        </select>
      </div>

      <section
        className="aura-subordinate-section"
        aria-label="Individual bag purchase"
      >
        <p className="aura-subordinate-note">
          Prefer no recurring plan? Standard one-time order · 250g · {grind}
        </p>
        <button
          type="button"
          className="aura-cta-one-time"
          disabled={!isInteractive}
          data-prooflab-target="primary-goal"
        >
          Order Single 250g Bag ($22)
        </button>
      </section>
    </article>
  );
}
