import { useEffect, useRef } from 'react';
import { VESPERA_STUDY } from '../domain/studyDefinition';
import '../styles/runner.css';

export interface PresentationScreenProps {
  sessionCount: number;
  onStartExperiment: () => void;
  onReturnOverview: () => void;
  onInspectResults: () => void;
}

/**
 * Heavenly Swiss editorial broadsheet explaining why visually impressive AI-generated
 * websites fail real usability tasks and how ProofLab evaluates them empirically.
 */
export function PresentationScreen({
  sessionCount,
  onStartExperiment,
  onReturnOverview,
  onInspectResults,
}: PresentationScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <article
      className="pl-presentation-sheet"
      aria-labelledby="pl-presentation-heading"
    >
      <div className="pl-presentation-header">
        <h1
          ref={headingRef}
          tabIndex={-1}
          id="pl-presentation-heading"
          className="pl-presentation-title"
        >
          Why Pretty Websites Still Confuse People
        </h1>

        <p className="pl-lead">
          AI tools can design dramatic pages in seconds, yet hide the button
          visitors actually came for behind flashy slogans and extra clutter.
          ProofLab helps anyone test real usability — both in a 2-minute live
          comparison and through automatic checks on your own website.
        </p>

        <div className="pl-cta-row">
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
            onClick={onReturnOverview}
          >
            Back to Home
          </button>
          <button
            type="button"
            className="pl-btn pl-btn-ghost"
            onClick={onInspectResults}
          >
            See Results ({sessionCount})
          </button>
        </div>
      </div>

      <div className="pl-presentation-body">
        <section
          className="pl-presentation-band"
          aria-labelledby="pl-pres-motivation"
        >
          <div className="pl-presentation-aside">
            <span className="pl-presentation-numeral" aria-hidden="true">
              01
            </span>
            <h2 id="pl-pres-motivation" className="pl-presentation-h2">
              Why We Built ProofLab
            </h2>
          </div>
          <div className="pl-presentation-content">
            <p className="pl-cell-copy">
              A website should be judged by whether real people can actually use
              it — not just how good a screenshot looks. ProofLab builds on
              three simple principles from{' '}
              <strong>RC&apos;s Frontend Skill</strong>:
            </p>
            <ul className="pl-quote-list">
              <li>&ldquo;Functional truth over demos.&rdquo;</li>
              <li>
                &ldquo;Distinctiveness never overrides task success or measurable
                responsiveness.&rdquo;
              </li>
              <li>
                &ldquo;Effects on engagement, task completion and performance
                must be tested for the actual product and audience.&rdquo;
              </li>
            </ul>
          </div>
        </section>

        <section
          className="pl-presentation-band"
          aria-labelledby="pl-pres-specimens"
        >
          <div className="pl-presentation-aside">
            <span className="pl-presentation-numeral" aria-hidden="true">
              02
            </span>
            <h2 id="pl-pres-specimens" className="pl-presentation-h2">
              Two Websites, One Simple Goal
            </h2>
          </div>
          <div className="pl-presentation-content">
            <p className="pl-cell-copy">
              In the live test, everyone tries the same coffee order on two
              mystery designs (<strong>Interface 01</strong> and{' '}
              <strong>Interface 02</strong>). We shuffle which one appears first
              so neither design gets an unfair head start.
            </p>

            <div className="pl-overview-grid">
              <div className="pl-overview-cell">
                <h3 className="pl-cell-label">
                  Version A: {VESPERA_STUDY.variants.A.name}
                </h3>
                <p className="pl-cell-copy">
                  {VESPERA_STUDY.variants.A.summary}
                </p>
              </div>
              <div className="pl-overview-cell">
                <h3 className="pl-cell-label">
                  Version B: {VESPERA_STUDY.variants.B.name}
                </h3>
                <p className="pl-cell-copy">
                  {VESPERA_STUDY.variants.B.summary}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          className="pl-presentation-band"
          aria-labelledby="pl-pres-honesty"
        >
          <div className="pl-presentation-aside">
            <span className="pl-presentation-numeral" aria-hidden="true">
              03
            </span>
            <h2 id="pl-pres-honesty" className="pl-presentation-h2">
              Clear Facts, No Fake Scores
            </h2>
          </div>
          <div className="pl-presentation-content">
            <div className="pl-steps-grid">
              <div className="pl-step-cell">
                <h3 className="pl-cell-label">What We Measure</h3>
                <p className="pl-cell-copy">
                  Whether you finished, how many seconds it took, and which
                  distracting buttons or unclickable spots caused wrong clicks.
                </p>
              </div>
              <div className="pl-step-cell">
                <h3 className="pl-cell-label">Your Personal Take</h3>
                <p className="pl-cell-copy">
                  After finishing, you can note which website felt better — kept
                  separate so personal taste never alters the measured numbers.
                </p>
              </div>
              <div className="pl-step-cell">
                <h3 className="pl-cell-label">Check Your Own Website Too</h3>
                <p className="pl-cell-copy">
                  Open <strong>Site Audits</strong> to run automated real-browser
                  usability, accessibility, and mobile checks on your own web
                  projects through 9 coding assistants or your terminal.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </article>
  );
}
