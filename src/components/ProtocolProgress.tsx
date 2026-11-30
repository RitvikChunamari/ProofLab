import '../styles/runner.css';

export interface ProtocolProgressProps {
  step: 1 | 2 | 3 | 4;
  label: string;
}

const PROTOCOL_STEPS: ReadonlyArray<{
  step: 1 | 2 | 3 | 4;
  shortLabel: string;
}> = [
  { step: 1, shortLabel: '01 Briefing' },
  { step: 2, shortLabel: '02 Interface 01' },
  { step: 3, shortLabel: '03 Intermission' },
  { step: 4, shortLabel: '04 Interface 02' },
];

/**
 * Precision Swiss step calibration bar that stays mounted across experiment phases so
 * progress animates strictly on phase boundaries with zero motion during active timed tasks.
 */
export function ProtocolProgress({ step, label }: ProtocolProgressProps) {
  const scale = Number((step / 4).toFixed(2));

  return (
    <div className="pl-protocol-progress">
      <div className="pl-protocol-progress-meta">
        <span className="pl-protocol-step-code">Step 0{step} / 04</span>
        <span className="pl-protocol-step-label">{label}</span>
      </div>
      <div
        className="pl-progress-track"
        role="progressbar"
        aria-label="Experiment protocol progress"
        aria-valuemin={1}
        aria-valuemax={4}
        aria-valuenow={step}
        aria-valuetext={`Step ${step} of 4: ${label}`}
      >
        <div
          className="pl-progress-fill"
          style={{ transform: `scaleX(${scale})` }}
        />
      </div>
      <div className="pl-protocol-checkpoints" aria-hidden="true">
        {PROTOCOL_STEPS.map((item) => {
          const state =
            item.step < step
              ? 'done'
              : item.step === step
                ? 'active'
                : 'upcoming';
          return (
            <span
              key={item.step}
              className="pl-protocol-checkpoint"
              data-state={state}
            >
              <span className="pl-protocol-checkpoint-tick" />
              <span className="pl-protocol-checkpoint-code">
                {item.shortLabel}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
