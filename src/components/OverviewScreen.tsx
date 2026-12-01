import { assignPresentationOrder } from '../domain/experimentEngine';
import { VESPERA_STUDY } from '../domain/studyDefinition';
import { ClaimEvidenceCompare } from './ClaimEvidenceCompare';
import { CurtainHeadline } from './CurtainHeadline';
import { LuminousTopography } from './LuminousTopography';
import '../styles/runner.css';

export interface OverviewScreenProps {
  sessionCount: number;
  queryOrder?: string | null;
  reducedMotion?: boolean;
  sharedCollectionStatus?: {
    configured: boolean;
    summary: string;
  };
  onStartExperiment: () => void;
  onInspectResults: () => void;
  onInspectPresentation?: () => void;
  onInspectAudits?: () => void;
}

const HERO_HEADLINE_LINES = [
  { text: "Pretty isn't always", tone: 'primary' as const },
  {
    text: 'easy to use.',
    emphasisWord: 'use.',
    tone: 'accent' as const,
  },
  {
    text: 'ProofLab — See if a website actually works for real people',
    tone: 'sub' as const,
  },
];

/**
 * Public-facing Heavenly Swiss landing experience introducing ProofLab in plain,
 * friendly English for everyday visitors alongside its automatic website checks.
 */
export function OverviewScreen({
  sessionCount,
  queryOrder = null,
  reducedMotion = false,
  sharedCollectionStatus,
  onStartExperiment,
  onInspectResults,
  onInspectPresentation,
  onInspectAudits,
}: OverviewScreenProps) {
  const nextOrder = assignPresentationOrder(sessionCount, queryOrder);

  return (
    <div className="pl-landing">
      {/* BAND 1: Monumental Swiss-Editorial Hero + Luminous Architectural Topography */}
      <section
        className="pl-hero-band"
        aria-labelledby="pl-overview-heading"
      >
        <LuminousTopography reducedMotion={reducedMotion} />

        <div className="pl-container pl-hero-inner">
          <div className="pl-hero-index-strip" aria-hidden="true">
            <span className="pl-hero-coord">
              LIVE 2-MINUTE WEBSITE TEST
            </span>
            <div className="pl-hero-coord-group">
              <span className="pl-hero-coord">TRY 2 DESIGNS</span>
              <span className="pl-hero-coord">NO SIGN-UP</span>
              <span className="pl-hero-coord">STAYS PRIVATE</span>
            </div>
          </div>

          <div className="pl-hero-grid">
            <div className="pl-hero-statement">
              <CurtainHeadline
                id="pl-overview-heading"
                className="pl-hero-display"
                lines={HERO_HEADLINE_LINES}
              />

              <p className="pl-hero-lead">
                AI can build a flashy website in seconds — but flashy pages
                often hide the buttons people actually need. Try a quick
                2-minute comparison of two coffee shops right here, or check
                your own website for confusing flows automatically.
              </p>

              <div className="pl-hero-cta-row">
                <button
                  type="button"
                  className="pl-btn pl-btn-primary pl-btn-hero"
                  onClick={onStartExperiment}
                >
                  <span>Try the 2-minute test</span>
                  <svg
                    className="pl-btn-arrow"
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M3 8H13M13 8L9 4M13 8L9 12"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <button
                  type="button"
                  className="pl-btn pl-btn-secondary"
                  onClick={onInspectResults}
                >
                  See Results ({sessionCount})
                </button>

                {onInspectAudits && (
                  <button
                    type="button"
                    className="pl-btn pl-btn-quiet"
                    onClick={onInspectAudits}
                  >
                    Check Your Own Site
                  </button>
                )}

                {onInspectPresentation && !onInspectAudits && (
                  <button
                    type="button"
                    className="pl-btn pl-btn-quiet"
                    onClick={onInspectPresentation}
                  >
                    How It Works
                  </button>
                )}
              </div>
            </div>

            <aside
              className="pl-hero-rail"
              data-testid="calibration-ledger"
              aria-label="Quick overview of the live test"
            >
              <div className="pl-rail-header">
                <h2 className="pl-rail-heading">What You&apos;ll Do</h2>
                <span className="pl-rail-status-pill">2 min · Free</span>
              </div>

              <dl className="pl-ledger-dl">
                <div className="pl-ledger-row">
                  <dt className="pl-ledger-dt">Your goal</dt>
                  <dd className="pl-ledger-dd">Order 1 bag of coffee</dd>
                </div>
                <div className="pl-ledger-row">
                  <dt className="pl-ledger-dt">Websites to try</dt>
                  <dd className="pl-ledger-dd">2 mystery designs (Order {nextOrder})</dd>
                </div>
                <div className="pl-ledger-row">
                  <dt className="pl-ledger-dt">Tests finished</dt>
                  <dd className="pl-ledger-dd">{sessionCount}</dd>
                </div>
                <div className="pl-ledger-row">
                  <dt className="pl-ledger-dt">Your privacy</dt>
                  <dd className="pl-ledger-dd">
                    {sharedCollectionStatus?.configured
                      ? 'Saved locally + optional anonymous stats'
                      : 'Saved only on this device'}
                  </dd>
                </div>
              </dl>

              <p className="pl-rail-note">
                We shuffle which design appears first and hide their names until
                the end so your results stay completely fair.
              </p>
            </aside>
          </div>
        </div>
      </section>

      {/* BAND 2: Interactive A/B Visual Showcase */}
      <section
        className="pl-compare-band"
        aria-labelledby="pl-compare-chapter-heading"
      >
        <div className="pl-container pl-chapter-grid">
          <div className="pl-chapter-aside">
            <span className="pl-editorial-numeral" aria-hidden="true">
              01
            </span>
            <h2
              id="pl-compare-chapter-heading"
              className="pl-chapter-heading"
            >
              Flashy design vs. clear design
            </h2>
            <p className="pl-chapter-copy">
              Eye-catching websites can look great in a screenshot, yet fill the
              page with extra buttons and confusing wording. Drag the slider to
              see the difference between a flashy layout and a clear, simple one
              before trying the live test.
            </p>
            <dl className="pl-pattern-legend" aria-label="Preview legend">
              <div className="pl-pattern-legend-row">
                <dt className="pl-pattern-legend-dt">
                  <span
                    className="pl-swatch pl-swatch-spectacle"
                    aria-hidden="true"
                  />
                  Left side
                </dt>
                <dd className="pl-pattern-legend-dd">
                  Flashy Design (more distractions)
                </dd>
              </div>
              <div className="pl-pattern-legend-row">
                <dt className="pl-pattern-legend-dt">
                  <span
                    className="pl-swatch pl-swatch-utility"
                    aria-hidden="true"
                  />
                  Right side
                </dt>
                <dd className="pl-pattern-legend-dd">
                  Clear Design (easy to scan)
                </dd>
              </div>
            </dl>
          </div>

          <ClaimEvidenceCompare />
        </div>
      </section>

      {/* BAND 3: Disciplined Editorial Storytelling — 3 Simple Steps */}
      <section
        className="pl-narrative-band"
        aria-labelledby="pl-how-it-works-heading"
      >
        <div className="pl-container pl-chapter-grid">
          <div className="pl-chapter-aside pl-chapter-aside-sticky">
            <span className="pl-editorial-numeral" aria-hidden="true">
              02
            </span>
            <h2 id="pl-how-it-works-heading" className="pl-chapter-heading">
              How the 2-minute test works
            </h2>
            <p className="pl-chapter-copy">
              One everyday shopping goal, two different website designs, and an
              instant side-by-side summary at the end.
            </p>
          </div>

          <div className="pl-protocol-chapters">
            <article className="pl-protocol-chapter">
              <span className="pl-protocol-num" aria-hidden="true">
                01
              </span>
              <div className="pl-protocol-body">
                <h3 className="pl-protocol-title">See your simple goal</h3>
                <p className="pl-protocol-copy">
                  Read one straightforward shopping goal before any timer starts:
                  order a single bag of coffee. No account or tech background
                  needed.
                </p>
              </div>
              <div className="pl-protocol-diagram" aria-hidden="true">
                <svg
                  className="pl-diagram-svg"
                  viewBox="0 0 156 84"
                  fill="none"
                  focusable="false"
                >
                  <rect
                    x="1"
                    y="1"
                    width="154"
                    height="82"
                    className="pl-diagram-frame"
                  />
                  <rect
                    x="14"
                    y="16"
                    width="34"
                    height="8"
                    className="pl-diagram-sunlight-fill"
                  />
                  <line
                    x1="14"
                    y1="34"
                    x2="108"
                    y2="34"
                    className="pl-diagram-line"
                  />
                  <line
                    x1="14"
                    y1="44"
                    x2="92"
                    y2="44"
                    className="pl-diagram-muted"
                  />
                  <line
                    x1="14"
                    y1="54"
                    x2="76"
                    y2="54"
                    className="pl-diagram-muted"
                  />
                  <circle
                    cx="132"
                    cy="44"
                    r="13"
                    className="pl-diagram-frame"
                  />
                  <path
                    d="M132 37V44L137 47"
                    className="pl-diagram-accent-stroke"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </article>

            <article className="pl-protocol-chapter">
              <span className="pl-protocol-num" aria-hidden="true">
                02
              </span>
              <div className="pl-protocol-body">
                <h3 className="pl-protocol-title">Try Website 1, then Website 2</h3>
                <p className="pl-protocol-copy">
                  Complete the exact same order on both mystery websites, with a
                  short untimed pause in between so you never feel rushed.
                </p>
              </div>
              <div className="pl-protocol-diagram" aria-hidden="true">
                <svg
                  className="pl-diagram-svg"
                  viewBox="0 0 156 84"
                  fill="none"
                  focusable="false"
                >
                  <rect
                    x="1"
                    y="10"
                    width="58"
                    height="64"
                    className="pl-diagram-frame"
                  />
                  <rect
                    x="97"
                    y="10"
                    width="58"
                    height="64"
                    className="pl-diagram-frame"
                  />
                  <rect
                    x="9"
                    y="20"
                    width="42"
                    height="6"
                    className="pl-diagram-cloud-fill"
                  />
                  <rect
                    x="9"
                    y="32"
                    width="30"
                    height="4"
                    className="pl-diagram-cloud-fill"
                  />
                  <rect
                    x="105"
                    y="20"
                    width="42"
                    height="6"
                    className="pl-diagram-cloud-fill"
                  />
                  <rect
                    x="105"
                    y="52"
                    width="42"
                    height="12"
                    className="pl-diagram-accent-fill"
                  />
                  <line
                    x1="65"
                    y1="42"
                    x2="91"
                    y2="42"
                    className="pl-diagram-line"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx="78"
                    cy="42"
                    r="4"
                    className="pl-diagram-sunlight-fill"
                  />
                </svg>
              </div>
            </article>

            <article className="pl-protocol-chapter">
              <span className="pl-protocol-num" aria-hidden="true">
                03
              </span>
              <div className="pl-protocol-body">
                <h3 className="pl-protocol-title">
                  See What Actually Happened
                </h3>
                <p className="pl-protocol-copy">
                  Compare how fast you finished, see which buttons caused wrong
                  clicks, share which design felt better, or save your results.
                </p>
              </div>
              <div className="pl-protocol-diagram" aria-hidden="true">
                <svg
                  className="pl-diagram-svg"
                  viewBox="0 0 156 84"
                  fill="none"
                  focusable="false"
                >
                  <rect
                    x="1"
                    y="1"
                    width="154"
                    height="82"
                    className="pl-diagram-frame"
                  />
                  <line
                    x1="14"
                    y1="26"
                    x2="142"
                    y2="26"
                    className="pl-diagram-muted"
                  />
                  <rect
                    x="14"
                    y="22"
                    width="96"
                    height="8"
                    className="pl-diagram-cloud-fill"
                  />
                  <line
                    x1="14"
                    y1="48"
                    x2="142"
                    y2="48"
                    className="pl-diagram-muted"
                  />
                  <rect
                    x="14"
                    y="44"
                    width="48"
                    height="8"
                    className="pl-diagram-accent-fill"
                  />
                  <line
                    x1="14"
                    y1="66"
                    x2="66"
                    y2="66"
                    className="pl-diagram-line"
                  />
                  <rect
                    x="114"
                    y="61"
                    width="28"
                    height="10"
                    className="pl-diagram-sunlight-fill"
                  />
                </svg>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* BAND 4: Honest Answers, Privacy & Checking Your Own Website */}
      <section
        className="pl-integrity-band"
        aria-labelledby="pl-integrity-heading"
      >
        <div className="pl-container pl-chapter-grid">
          <div className="pl-chapter-aside">
            <span className="pl-editorial-numeral" aria-hidden="true">
              03
            </span>
            <h2 id="pl-integrity-heading" className="pl-chapter-heading">
              Built for honest answers
            </h2>
          </div>

          <div className="pl-integrity-columns">
            <div className="pl-integrity-item">
              <h3 className="pl-integrity-heading">Real clicks, no fake scores</h3>
              <p className="pl-integrity-copy">
                ProofLab measures real completion time and real wrong clicks
                instead of guessing with made-up &ldquo;AI design scores.&rdquo;{' '}
                {VESPERA_STUDY.methodologicalCaveat}
              </p>
            </div>

            <div className="pl-integrity-item">
              <h3 className="pl-integrity-heading">Private — and ready for your own site</h3>
              <p className="pl-integrity-copy">
                {sharedCollectionStatus?.configured
                  ? `${sharedCollectionStatus.summary} Everything stays in your browser with zero accounts or tracking.`
                  : 'Everything stays in your browser — zero accounts, zero ads, and zero tracking. Already have two versions of a website? Open Site Audits above to paste two links or connect your AI assistant via MCP.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
