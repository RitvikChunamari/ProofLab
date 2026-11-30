import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SlidingSegmentedControl } from '../../src/components/SlidingSegmentedControl';
import { PrecisionMetricValue } from '../../src/components/PrecisionMetricValue';
import { ResultsDashboard } from '../../src/components/ResultsDashboard';
import { VESPERA_STUDY } from '../../src/domain/studyDefinition';
import type { ExperimentSession } from '../../src/domain/types';

function createSession(overrides?: Partial<ExperimentSession>): ExperimentSession {
  return {
    schemaVersion: 1,
    sessionId: 'exp-swiss-telemetry-001',
    studyId: VESPERA_STUDY.studyId,
    presentationOrder: 'AB',
    createdAtIso: '2026-11-26T00:00:00.000Z',
    variantA: {
      variantId: 'A',
      blindedLabel: 'Interface 01',
      testedFirst: true,
      status: 'completed',
      succeeded: true,
      elapsedMs: 12450,
      completionInputMethod: 'pointer',
      incorrectClicks: [
        {
          id: 'err-1',
          category: 'decoy',
          targetId: 'initiate-ritual',
          label: 'Initiate Ritual — Ultra-Long Poetic Action Label For Wrapping Verification',
          reason: 'Ambiguous poetic label diverts users from single-bag checkout',
          timestampOffsetMs: 2100,
          inputMethod: 'pointer',
        },
        {
          id: 'err-2',
          category: 'dead-surface',
          targetId: 'roast-badge',
          label: 'Roast Level 02',
          reason: 'Decorative chip mimics an interactive control',
          timestampOffsetMs: 4200,
          inputMethod: 'pointer',
        },
      ],
      incorrectClickCount: 2,
      startedAtIso: '2026-11-26T00:00:00.000Z',
      endedAtIso: '2026-11-26T00:00:12.450Z',
    },
    variantB: {
      variantId: 'B',
      blindedLabel: 'Interface 02',
      testedFirst: false,
      status: 'completed',
      succeeded: true,
      elapsedMs: 3200,
      completionInputMethod: 'keyboard',
      incorrectClicks: [],
      incorrectClickCount: 0,
      startedAtIso: '2026-11-26T00:00:20.000Z',
      endedAtIso: '2026-11-26T00:00:23.200Z',
    },
    ...overrides,
  };
}

const LOCAL_STATUS = {
  configured: false,
  endpointOrigin: null,
  summary: 'Local-only mode: all experiment telemetry stays in this browser.',
};

describe('SlidingSegmentedControl', () => {
  it('supports WAI-ARIA tablist keyboard navigation (ArrowRight, ArrowLeft, Home, End)', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    const options = [
      { value: 'all', label: 'All Evidence', panelId: 'panel-1' },
      { value: 'comparison', label: 'Comparison', panelId: 'panel-1' },
      { value: 'diagnostics', label: 'Diagnostics', badge: 2, panelId: 'panel-1' },
    ] as const;

    render(
      <SlidingSegmentedControl
        options={options}
        value="all"
        onChange={handleChange}
        ariaLabel="Results views"
        mode="tabs"
        variant="underline"
      />,
    );

    const tablist = screen.getByRole('tablist', { name: 'Results views' });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('tabindex', '0');
    expect(tabs[1]).toHaveAttribute('tabindex', '-1');

    tabs[0].focus();
    await user.keyboard('{ArrowRight}');
    expect(handleChange).toHaveBeenLastCalledWith('comparison');

    await user.keyboard('{End}');
    expect(handleChange).toHaveBeenLastCalledWith('diagnostics');

    await user.keyboard('{Home}');
    expect(handleChange).toHaveBeenLastCalledWith('all');
  });

  it('supports toggle group mode with aria-pressed semantics', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(
      <SlidingSegmentedControl
        options={[
          { value: 'both', label: 'Compare Both' },
          { value: 'A', label: 'Inspect Version A' },
        ]}
        value="both"
        onChange={handleChange}
        ariaLabel="Attribution Lens"
        mode="toggle"
      />,
    );

    const compareBtn = screen.getByRole('button', { name: 'Compare Both' });
    const inspectABtn = screen.getByRole('button', { name: 'Inspect Version A' });
    expect(compareBtn).toHaveAttribute('aria-pressed', 'true');
    expect(inspectABtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(inspectABtn);
    expect(handleChange).toHaveBeenCalledWith('A');
  });
});

describe('PrecisionMetricValue', () => {
  it('renders exact unbroken text nodes without rounding or animating placeholders', () => {
    const { rerender } = render(
      <PrecisionMetricValue value="12450.25s" transitionKey="s1" />,
    );
    const metric = screen.getByText('12450.25s');
    expect(metric).toHaveAttribute('data-precision-metric', 'true');

    rerender(<PrecisionMetricValue value="—" />);
    const placeholder = screen.getByText('—');
    expect(placeholder).not.toHaveAttribute('data-precision-metric');
  });
});

describe('ResultsDashboard Swiss Comparison Visual, View Tabs & Edge Cases', () => {
  it('renders noise-floor equivalence callout when completion times are within 300ms', () => {
    const noiseSession = createSession({
      sessionId: 'exp-noise-floor',
      variantA: {
        ...createSession().variantA,
        elapsedMs: 4100,
        incorrectClicks: [],
        incorrectClickCount: 0,
      },
      variantB: {
        ...createSession().variantB,
        elapsedMs: 4320,
      },
    });

    render(
      <ResultsDashboard
        sessions={[noiseSession]}
        activeSessionId="exp-noise-floor"
        sharedCollectionStatus={LOCAL_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    const callout = screen.getByTestId('noise-floor-callout');
    expect(callout).toHaveTextContent(/0\.22s.*within the 300 ms equivalence band/i);
  });

  it('withholds proportional speed bars honestly on abandoned sessions and supports results view filtering & export confirmation', async () => {
    const user = userEvent.setup();
    const onExportJson = vi.fn();
    const abandonedSession = createSession({
      sessionId: 'exp-abandoned-honest',
      variantA: {
        ...createSession().variantA,
        status: 'abandoned',
        succeeded: false,
        completionInputMethod: null,
        elapsedMs: 99450,
      },
    });

    const { container } = render(
      <ResultsDashboard
        sessions={[abandonedSession]}
        activeSessionId="exp-abandoned-honest"
        sharedCollectionStatus={LOCAL_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={onExportJson}
        onClearAll={vi.fn()}
      />,
    );

    expect(container.querySelectorAll('.pl-speed-bar-fill')).toHaveLength(0);
    expect(screen.getByTestId('speed-comparison-omitted')).toHaveTextContent(
      /withheld because abandoned runs stop before task completion/i,
    );
    expect(
      within(screen.getByTestId('variant-card-A')).getByText('99.45s'),
    ).toBeInTheDocument();

    // Switch to Wrong Clicks tab cleanly
    const diagnosticsTab = screen.getByRole('tab', { name: /Wrong Clicks/i });
    await user.click(diagnosticsTab);
    expect(diagnosticsTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('diagnostics-A')).toBeInTheDocument();
    expect(screen.queryByTestId('cohort-summary')).not.toBeInTheDocument();

    // Switch to Totals & Notes tab cleanly
    const cohortTab = screen.getByRole('tab', { name: /Totals & Notes/i });
    await user.click(cohortTab);
    expect(screen.getByTestId('cohort-summary')).toBeInTheDocument();
    expect(screen.queryByTestId('variant-card-A')).not.toBeInTheDocument();

    // Return to All Results
    await user.click(screen.getByRole('tab', { name: 'All Results' }));
    expect(screen.getByTestId('variant-card-A')).toBeInTheDocument();
    expect(screen.getByTestId('diagnostics-A')).toBeInTheDocument();
    expect(screen.getByTestId('cohort-summary')).toBeInTheDocument();

    // Export JSON emits accessible confirmation status
    await user.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(onExportJson).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Exported prooflab-results-v1.json')).toBeInTheDocument();
  });
});
