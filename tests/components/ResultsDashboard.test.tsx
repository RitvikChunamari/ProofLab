import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StorageBanner } from '../../src/components/StorageBanner';
import { ResultsDashboard } from '../../src/components/ResultsDashboard';
import { VESPERA_STUDY } from '../../src/domain/studyDefinition';
import type {
  ExperimentSession,
  IncorrectClickEvent,
  PresentationOrder,
  TaskStatus,
  VariantId,
  VariantRunResult,
} from '../../src/domain/types';

function makeIncorrectClick(
  overrides: Partial<IncorrectClickEvent> & {
    id: string;
    category: 'decoy' | 'dead-surface';
    targetId: string;
    label: string;
    reason: string;
  },
): IncorrectClickEvent {
  return {
    timestampOffsetMs: 1200,
    inputMethod: 'pointer',
    ...overrides,
  };
}

function makeVariantResult(params: {
  variantId: VariantId;
  blindedLabel: 'Interface 01' | 'Interface 02';
  testedFirst: boolean;
  status: TaskStatus;
  elapsedMs: number;
  incorrectClicks?: IncorrectClickEvent[];
}): VariantRunResult {
  const incorrectClicks = params.incorrectClicks ?? [];
  const succeeded = params.status === 'completed';
  return {
    variantId: params.variantId,
    blindedLabel: params.blindedLabel,
    testedFirst: params.testedFirst,
    status: params.status,
    succeeded,
    elapsedMs: params.elapsedMs,
    completionInputMethod: succeeded ? 'pointer' : null,
    incorrectClicks,
    incorrectClickCount: incorrectClicks.length,
    startedAtIso: '2026-11-15T07:00:00.000Z',
    endedAtIso: '2026-11-15T07:00:15.000Z',
  };
}

function makeSession(params: {
  sessionId: string;
  order: PresentationOrder;
  aStatus: TaskStatus;
  aMs: number;
  aClicks?: IncorrectClickEvent[];
  bStatus: TaskStatus;
  bMs: number;
  bClicks?: IncorrectClickEvent[];
}): ExperimentSession {
  const aFirst = params.order === 'AB';
  return {
    schemaVersion: 1,
    sessionId: params.sessionId,
    studyId: VESPERA_STUDY.studyId,
    presentationOrder: params.order,
    createdAtIso: '2026-11-15T07:00:00.000Z',
    variantA: makeVariantResult({
      variantId: 'A',
      blindedLabel: aFirst ? 'Interface 01' : 'Interface 02',
      testedFirst: aFirst,
      status: params.aStatus,
      elapsedMs: params.aMs,
      incorrectClicks: params.aClicks,
    }),
    variantB: makeVariantResult({
      variantId: 'B',
      blindedLabel: aFirst ? 'Interface 02' : 'Interface 01',
      testedFirst: !aFirst,
      status: params.bStatus,
      elapsedMs: params.bMs,
      incorrectClicks: params.bClicks,
    }),
  };
}

const LOCAL_ONLY_STATUS = {
  configured: false,
  endpointOrigin: null,
  summary: 'Local-only mode: all experiment telemetry stays in this browser.',
};

describe('StorageBanner', () => {
  it('renders nothing when storage status is persistent_ok', () => {
    const { container } = render(
      <StorageBanner
        status="persistent_ok"
        onResetStorage={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when dismissed is true', () => {
    const { container } = render(
      <StorageBanner
        status="corrupted_recovered"
        dismissed={true}
        onResetStorage={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders corrupted_recovered warning banner with Clear Corrupted Data and Dismiss actions', async () => {
    const user = userEvent.setup();
    const onResetStorage = vi.fn();
    const onDismiss = vi.fn();

    render(
      <StorageBanner
        status="corrupted_recovered"
        onResetStorage={onResetStorage}
        onDismiss={onDismiss}
      />,
    );

    const banner = screen.getByRole('status');
    expect(banner).toHaveClass('pl-storage-banner', 'pl-storage-banner-warning');
    expect(banner).toHaveTextContent(
      'Saved local results were unreadable and could not be loaded. Starting with a clean session ledger.',
    );

    await user.click(
      screen.getByRole('button', { name: 'Clear Corrupted Data' }),
    );
    expect(onResetStorage).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders memory_fallback warning banner with Dismiss action and no Clear Corrupted Data button', async () => {
    const user = userEvent.setup();
    const onResetStorage = vi.fn();
    const onDismiss = vi.fn();

    render(
      <StorageBanner
        status="memory_fallback"
        onResetStorage={onResetStorage}
        onDismiss={onDismiss}
      />,
    );

    const banner = screen.getByRole('status');
    expect(banner).toHaveClass('pl-storage-banner', 'pl-storage-banner-warning');
    expect(banner).toHaveTextContent(
      'Browser storage is unavailable. Your results are stored in memory for this session only and will clear when you close this tab.',
    );
    expect(
      screen.queryByRole('button', { name: 'Clear Corrupted Data' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('ResultsDashboard', () => {
  it('renders honest empty state with zero fabricated averages or bars when no sessions exist', async () => {
    const user = userEvent.setup();
    const onStartNewExperiment = vi.fn();

    const { container } = render(
      <ResultsDashboard
        sessions={[]}
        activeSessionId={null}
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={onStartNewExperiment}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('heading', {
        name: 'No test results recorded yet',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/0 completed tests/i)).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText(VESPERA_STUDY.methodologicalCaveat),
    ).toBeInTheDocument();
    expect(
      screen.getByText(LOCAL_ONLY_STATUS.summary),
    ).toBeInTheDocument();

    // Must never fabricate fake 0.0s averages or synthetic comparison bars
    expect(screen.queryByText(/0\.00?s/)).not.toBeInTheDocument();
    expect(container.querySelectorAll('.pl-speed-bar-fill')).toHaveLength(0);

    await user.click(
      screen.getByRole('button', { name: 'Try the 2-minute test' }),
    );
    expect(onStartNewExperiment).toHaveBeenCalledTimes(1);
  });

  it('displays complete side-by-side comparison, speed bars, deltas, and diagnostic attribution', () => {
    const session = makeSession({
      sessionId: 'exp-001',
      order: 'AB',
      aStatus: 'completed',
      aMs: 12400,
      aClicks: [
        makeIncorrectClick({
          id: 'c1',
          category: 'decoy',
          targetId: 'poetic-ritual-cta',
          label: 'Initiate Ritual',
          reason: 'Poetic CTA label does not clarify purchase type or product',
        }),
        makeIncorrectClick({
          id: 'c2',
          category: 'decoy',
          targetId: 'subscribe-save',
          label: 'Subscribe & Save 15%',
          reason: 'Pre-selected recurring subscription conflicts with one-time goal',
        }),
        makeIncorrectClick({
          id: 'c3',
          category: 'dead-surface',
          targetId: 'roast-pill',
          label: 'Roast Level 02 badge',
          reason: 'Decorative metadata badge visually resembles an interactive filter chip',
        }),
      ],
      bStatus: 'completed',
      bMs: 3150,
      bClicks: [],
    });

    const { container } = render(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="exp-001"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(
      screen.getByText('Directional Session Evidence (N=1)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Version B performed better — faster completion and fewer incorrect clicks/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Tested first: Version A/)).toBeInTheDocument();
    expect(screen.getByText(/A -> B/)).toBeInTheDocument();

    // Variant cards unblinded names and badges
    const cardA = screen.getByTestId('variant-card-A');
    expect(
      within(cardA).getByText(VESPERA_STUDY.variants.A.name),
    ).toBeInTheDocument();
    expect(within(cardA).getByText('Tested 1st')).toBeInTheDocument();
    expect(within(cardA).getByText('Completed')).toBeInTheDocument();
    expect(within(cardA).getByText('12.40s')).toBeInTheDocument();

    const cardB = screen.getByTestId('variant-card-B');
    expect(
      within(cardB).getByText(VESPERA_STUDY.variants.B.name),
    ).toBeInTheDocument();
    expect(within(cardB).getByText('Tested 2nd')).toBeInTheDocument();
    expect(within(cardB).getByText('Completed')).toBeInTheDocument();
    expect(within(cardB).getByText('3.15s')).toBeInTheDocument();

    // Deltas & proportional CSS speed bars
    expect(
      screen.getByText(
        '9.25s faster on Version B (74.6% reduction vs. Version A)',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Version B had 3 fewer incorrect clicks/),
    ).toBeInTheDocument();

    const bars = container.querySelectorAll<HTMLElement>('.pl-speed-bar-fill');
    expect(bars).toHaveLength(2);
    expect(bars[0].style.transform).toMatch(/^scaleX\(1(\.0+)?\)$/);
    expect(bars[1].style.transform).toContain('scaleX(0.254');

    // Diagnostic Attribution ("What Caused Wrong Clicks")
    expect(screen.getByText(/What Caused Wrong Clicks/i)).toBeInTheDocument();
    const diagA = screen.getByTestId('diagnostics-A');
    expect(within(diagA).getByText('Initiate Ritual')).toBeInTheDocument();
    expect(within(diagA).getByText('Subscribe & Save 15%')).toBeInTheDocument();
    expect(within(diagA).getByText('Roast Level 02 badge')).toBeInTheDocument();
    expect(within(diagA).getAllByText('Decoy Control')).toHaveLength(2);
    expect(within(diagA).getByText('Dead Surface')).toBeInTheDocument();
    expect(
      within(diagA).getByText(
        'Poetic CTA label does not clarify purchase type or product',
      ),
    ).toBeInTheDocument();

    const diagB = screen.getByTestId('diagnostics-B');
    expect(
      within(diagB).getByText(
        '0 incorrect clicks — participant navigated cleanly to the primary goal.',
      ),
    ).toBeInTheDocument();
  });

  it('handles partial abandonment honestly without fabricating a speed bar or completion average', () => {
    const session = makeSession({
      sessionId: 'exp-002',
      order: 'BA',
      bStatus: 'completed',
      bMs: 3800,
      bClicks: [],
      aStatus: 'abandoned',
      aMs: 18200,
      aClicks: [
        makeIncorrectClick({
          id: 'a1',
          category: 'decoy',
          targetId: 'poetic-ritual-cta',
          label: 'Initiate Ritual',
          reason: 'Poetic CTA label does not clarify purchase type or product',
        }),
        makeIncorrectClick({
          id: 'a2',
          category: 'decoy',
          targetId: 'reserve-club',
          label: 'Unlock Reserve Club',
          reason: 'Membership promotion diverts from one-time order',
        }),
        makeIncorrectClick({
          id: 'a3',
          category: 'dead-surface',
          targetId: 'roast-pill',
          label: 'Roast Level 02',
          reason: 'Decorative badge styled like chip',
        }),
        makeIncorrectClick({
          id: 'a4',
          category: 'dead-surface',
          targetId: 'direct-trade',
          label: 'Direct Trade',
          reason: 'Decorative badge styled like chip',
        }),
      ],
    });

    const { container } = render(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId={null}
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        'Task completion: Version B completed while Version A was abandoned',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Tested first: Version B/)).toBeInTheDocument();
    expect(screen.getByText(/B -> A/)).toBeInTheDocument();

    const cardA = screen.getByTestId('variant-card-A');
    expect(within(cardA).getByText('Incomplete (Abandoned)')).toBeInTheDocument();
    expect(within(cardA).getByText('Tested 2nd')).toBeInTheDocument();
    expect(within(cardA).getByText('18.20s')).toBeInTheDocument();

    expect(
      screen.getByText(
        'N/A (Version A incomplete — speed cannot be compared)',
      ),
    ).toBeInTheDocument();

    // Speed bar must be omitted when either variant is abandoned
    expect(container.querySelectorAll('.pl-speed-bar-fill')).toHaveLength(0);

    // Cohort mean completion time for Variant A must be "—" when 0 runs completed
    const cohortSection = screen.getByTestId('cohort-summary');
    expect(within(cohortSection).getByText('0.0% (0/1)')).toBeInTheDocument();
    expect(within(cohortSection).getByText('100.0% (1/1)')).toBeInTheDocument();
    expect(within(cohortSection).getByText('—')).toBeInTheDocument();
    expect(within(cohortSection).getByText('3.80s')).toBeInTheDocument();
  });

  it('handles both variants abandoned without declaring a winner or speed bar', () => {
    const session = makeSession({
      sessionId: 'exp-003',
      order: 'AB',
      aStatus: 'abandoned',
      aMs: 14000,
      aClicks: [],
      bStatus: 'abandoned',
      bMs: 9500,
      bClicks: [
        makeIncorrectClick({
          id: 'b1',
          category: 'decoy',
          targetId: 'sub-radio',
          label: 'Recurring subscription',
          reason: 'Selected subscription instead of one-time purchase',
        }),
      ],
    });

    const { container } = render(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="exp-003"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        'Incomplete comparison — neither interface achieved task completion',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('N/A — no completed tasks to compare'),
    ).toBeInTheDocument();
    expect(container.querySelectorAll('.pl-speed-bar-fill')).toHaveLength(0);

    // Honest diagnostic copy for abandoned run with 0 incorrect clicks
    const diagA = screen.getByTestId('diagnostics-A');
    expect(
      within(diagA).queryByText(/navigated cleanly to the primary goal/i),
    ).not.toBeInTheDocument();
    expect(
      within(diagA).getByText(/0 incorrect clicks/i),
    ).toBeInTheDocument();
  });

  it('reports inconclusive evidence on speed-vs-accuracy trade-offs and noise-floor differences', () => {
    const tradeoffSession = makeSession({
      sessionId: 'exp-004',
      order: 'AB',
      aStatus: 'completed',
      aMs: 4100,
      aClicks: [
        makeIncorrectClick({
          id: 't1',
          category: 'decoy',
          targetId: 'poetic-ritual-cta',
          label: 'Initiate Ritual',
          reason: 'Poetic CTA label does not clarify purchase type or product',
        }),
      ],
      bStatus: 'completed',
      bMs: 6400,
      bClicks: [],
    });

    const { rerender } = render(
      <ResultsDashboard
        sessions={[tradeoffSession]}
        activeSessionId="exp-004"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        'Inconclusive evidence — trade-off between speed and click accuracy',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(VESPERA_STUDY.methodologicalCaveat),
    ).toBeInTheDocument();

    const noiseFloorSession = makeSession({
      sessionId: 'exp-005',
      order: 'BA',
      aStatus: 'completed',
      aMs: 5000,
      bStatus: 'completed',
      bMs: 5250,
    });

    rerender(
      <ResultsDashboard
        sessions={[noiseFloorSession]}
        activeSessionId="exp-005"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        'Inconclusive evidence — completion times differ within 300 ms measurement noise',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('0.25s difference (within 300 ms measurement noise)'),
    ).toBeInTheDocument();
  });

  it('computes multi-session cohort metrics excluding abandoned runs and lets user inspect other sessions', async () => {
    const user = userEvent.setup();

    const makeClicks = (count: number, prefix: string) =>
      Array.from({ length: count }, (_, idx) =>
        makeIncorrectClick({
          id: `${prefix}-${idx}`,
          category: 'decoy',
          targetId: 'poetic-ritual-cta',
          label: 'Initiate Ritual',
          reason: 'Poetic CTA label does not clarify purchase type or product',
        }),
      );

    const sessions: ExperimentSession[] = [
      makeSession({
        sessionId: 'exp-001',
        order: 'AB',
        aStatus: 'completed',
        aMs: 12400,
        aClicks: makeClicks(3, 's1a'),
        bStatus: 'completed',
        bMs: 3150,
        bClicks: [],
      }),
      makeSession({
        sessionId: 'exp-002',
        order: 'BA',
        aStatus: 'abandoned',
        aMs: 18200,
        aClicks: makeClicks(4, 's2a'),
        bStatus: 'completed',
        bMs: 3800,
        bClicks: [],
      }),
      makeSession({
        sessionId: 'exp-003',
        order: 'AB',
        aStatus: 'completed',
        aMs: 9600,
        aClicks: makeClicks(2, 's3a'),
        bStatus: 'completed',
        bMs: 2950,
        bClicks: makeClicks(1, 's3b'),
      }),
    ];

    render(
      <ResultsDashboard
        sessions={sessions}
        activeSessionId={null}
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    const cohortSection = screen.getByTestId('cohort-summary');
    expect(cohortSection).toHaveTextContent('3');
    expect(within(cohortSection).getByText('66.7% (2/3)')).toBeInTheDocument();
    expect(within(cohortSection).getByText('11.00s')).toBeInTheDocument();
    expect(within(cohortSection).getByText('100.0% (3/3)')).toBeInTheDocument();
    expect(within(cohortSection).getByText('3.30s')).toBeInTheDocument();
    // Total incorrect clicks: 9 for A, 1 for B
    expect(within(cohortSection).getByText(/^9\b/)).toBeInTheDocument();
    expect(within(cohortSection).getByText(/^1\b/)).toBeInTheDocument();

    // Defaults to latest session (exp-003), where Version A completed in 9.60s and repeated clicks group with count 2
    expect(
      within(screen.getByTestId('variant-card-A')).getByText('9.60s'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('diagnostics-A')).getByText(/2×/),
    ).toBeInTheDocument();

    // Switch session via session selector to exp-002
    const selector = screen.getByLabelText(/Inspect recorded session/i);
    await user.selectOptions(selector, 'exp-002');

    expect(
      within(screen.getByTestId('variant-card-A')).getByText(
        'Incomplete (Abandoned)',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('variant-card-A')).getByText('18.20s'),
    ).toBeInTheDocument();
  });

  it('displays Local Cohort Summary label when 5 or more sessions are stored', () => {
    const sessions = Array.from({ length: 5 }, (_, idx) =>
      makeSession({
        sessionId: `exp-00${idx + 1}`,
        order: idx % 2 === 0 ? 'AB' : 'BA',
        aStatus: 'completed',
        aMs: 10000,
        bStatus: 'completed',
        bMs: 4000,
      }),
    );

    render(
      <ResultsDashboard
        sessions={sessions}
        activeSessionId="exp-005"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(screen.getByText('Local Cohort Summary (N=5)')).toBeInTheDocument();
  });

  it('displays shared collection configuration and lastSharedSubmission status honestly', () => {
    const session = makeSession({
      sessionId: 'exp-001',
      order: 'AB',
      aStatus: 'completed',
      aMs: 9000,
      bStatus: 'completed',
      bMs: 3000,
    });

    const configuredStatus = {
      configured: true,
      endpointOrigin: 'https://metrics.example.org',
      summary:
        'Optional de-identified metric submission enabled for https://metrics.example.org.',
    };

    const { rerender } = render(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="exp-001"
        sharedCollectionStatus={configuredStatus}
        lastSharedSubmission={{
          submitted: true,
          mode: 'shared_endpoint',
          statusCode: 202,
        }}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(screen.getByText(configuredStatus.summary)).toBeInTheDocument();
    expect(screen.getByText(/HTTP 202/)).toBeInTheDocument();

    rerender(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="exp-001"
        sharedCollectionStatus={configuredStatus}
        lastSharedSubmission={{
          submitted: false,
          mode: 'shared_endpoint_error',
          reason: 'Shared endpoint returned HTTP 503 (Service Unavailable).',
        }}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/Shared endpoint returned HTTP 503/),
    ).toBeInTheDocument();

    rerender(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="non-existent-session-id"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        lastSharedSubmission={{
          submitted: false,
          mode: 'local_only',
          reason:
            'No shared collection endpoint configured; session remains local to this browser.',
        }}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(screen.getByText('Session exp-001')).toBeInTheDocument();
    expect(
      screen.getByText(
        'No shared collection endpoint configured; session remains local to this browser.',
      ),
    ).toBeInTheDocument();
  });

  it('requires two-step confirmation before calling onClearAll and invokes export/start callbacks', async () => {
    const user = userEvent.setup();
    const onStartNewExperiment = vi.fn();
    const onExportJson = vi.fn();
    const onClearAll = vi.fn();

    const session = makeSession({
      sessionId: 'exp-001',
      order: 'AB',
      aStatus: 'completed',
      aMs: 11000,
      bStatus: 'completed',
      bMs: 4000,
    });

    render(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="exp-001"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={onStartNewExperiment}
        onExportJson={onExportJson}
        onClearAll={onClearAll}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Try the 2-minute test' }),
    );
    expect(onStartNewExperiment).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(onExportJson).toHaveBeenCalledTimes(1);

    // Step 1: Click Clear All Results -> should NOT destroy data yet
    await user.click(screen.getByRole('button', { name: 'Clear All Results' }));
    expect(onClearAll).not.toHaveBeenCalled();

    const confirmBtn = screen.getByRole('button', {
      name: 'Delete Local Results',
    });
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    expect(confirmBtn).toBeInTheDocument();
    expect(cancelBtn).toBeInTheDocument();

    // Cancel aborts deletion
    await user.click(cancelBtn);
    expect(onClearAll).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: 'Delete Local Results' }),
    ).not.toBeInTheDocument();

    // Re-open and confirm deletion
    await user.click(screen.getByRole('button', { name: 'Clear All Results' }));
    await user.click(
      screen.getByRole('button', { name: 'Delete Local Results' }),
    );
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it('clearly distinguishes actual measurements, participant opinions, small-sample limitations, and automated checks', async () => {
    const user = userEvent.setup();
    const onSaveOpinion = vi.fn();
    const onReturnOverview = vi.fn();

    const session = makeSession({
      sessionId: 'exp-epistemic-1',
      order: 'AB',
      aStatus: 'completed',
      aMs: 11200,
      bStatus: 'completed',
      bMs: 4100,
    });

    render(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="exp-epistemic-1"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onReturnOverview={onReturnOverview}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
        onSaveOpinion={onSaveOpinion}
      />,
    );

    const grid = screen.getByTestId('evidence-distinction-grid');
    expect(
      within(grid).getByRole('heading', { name: /What We Measured/i }),
    ).toBeInTheDocument();
    expect(
      within(grid).getByRole('heading', { name: /What You Thought/i }),
    ).toBeInTheDocument();
    expect(
      within(grid).getByRole('heading', { name: /Keep Sample Size in Mind/i }),
    ).toBeInTheDocument();
    expect(
      within(grid).getByRole('heading', { name: /Built-In Fairness Checks/i }),
    ).toBeInTheDocument();
    expect(grid).toHaveTextContent(/never makes up fake/i);

    const opinionPanel = screen.getByTestId('participant-opinion-panel');
    const opinionSelect = within(opinionPanel).getByLabelText(
      /Which interface felt easier/i,
    ) as HTMLSelectElement;
    expect(opinionSelect.value).toBe('no_preference');
    expect(
      screen.getByRole('heading', { level: 1 }),
    ).toBeInTheDocument();
    await user.selectOptions(opinionSelect, 'Interface 02');
    await user.type(
      within(opinionPanel).getByLabelText(/Short reflection/i),
      'Confused by Initiate Ritual CTA',
    );
    await user.click(
      within(opinionPanel).getByRole('button', { name: /Save Opinion/i }),
    );

    expect(onSaveOpinion).toHaveBeenCalledTimes(1);
    expect(onSaveOpinion).toHaveBeenCalledWith(
      'exp-epistemic-1',
      expect.objectContaining({
        preferredInterface: 'Interface 02',
        comment: 'Confused by Initiate Ritual CTA',
      }),
    );

    await user.click(
      screen.getByRole('button', { name: /Return to Overview/i }),
    );
    expect(onReturnOverview).toHaveBeenCalledTimes(1);
  });

  it('supports interactive Comparative Attribution Lens cross-highlighting without distorting metrics', async () => {
    const user = userEvent.setup();
    const session = makeSession({
      sessionId: 'exp-lens-1',
      order: 'AB',
      aStatus: 'completed',
      aMs: 12400,
      aClicks: [
        makeIncorrectClick({
          id: 'c1',
          targetId: 'aura-ritual',
          label: 'Initiate Ritual',
          category: 'decoy',
          reason: 'Poetic CTA label does not clarify purchase type or product',
          timestampOffsetMs: 2100,
        }),
        makeIncorrectClick({
          id: 'c2',
          targetId: 'aura-sub',
          label: 'Subscribe & Save 15%',
          category: 'decoy',
          reason: 'Competing CTA draws eye before one-time purchase action',
          timestampOffsetMs: 4200,
        }),
        makeIncorrectClick({
          id: 'c3',
          targetId: 'aura-roast',
          label: 'Roast Level 02 badge',
          category: 'dead-surface',
          reason: 'Styled decorative spec chip mimics interactive filter',
          timestampOffsetMs: 6300,
        }),
      ],
      bStatus: 'completed',
      bMs: 3150,
    });

    const { container } = render(
      <ResultsDashboard
        sessions={[session]}
        activeSessionId="exp-lens-1"
        sharedCollectionStatus={LOCAL_ONLY_STATUS}
        onStartNewExperiment={vi.fn()}
        onExportJson={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    const grid = container.querySelector('.pl-results-grid');
    expect(grid).toHaveAttribute('data-inspected-variant', 'both');

    const bothBtn = screen.getByRole('button', { name: /^Show Both$/i });
    const inspectABtn = screen.getByRole('button', { name: /^Focus Version A$/i });
    const inspectBBtn = screen.getByRole('button', { name: /^Focus Version B$/i });
    expect(bothBtn).toHaveAttribute('aria-pressed', 'true');
    expect(inspectABtn).toHaveAttribute('aria-pressed', 'false');

    // Proportional error breakdown strips should reflect real counts cleanly
    const errorBreakdown = screen.getByTestId('error-breakdown-bars');
    expect(within(errorBreakdown).getByText(/2 Decoy · 1 Dead Surface/i)).toBeInTheDocument();
    expect(within(errorBreakdown).getByText(/0 Errors/i)).toBeInTheDocument();

    // Activate Focus Version A
    await user.click(inspectABtn);
    expect(inspectABtn).toHaveAttribute('aria-pressed', 'true');
    expect(bothBtn).toHaveAttribute('aria-pressed', 'false');
    expect(grid).toHaveAttribute('data-inspected-variant', 'A');
    expect(screen.getByTestId('lens-attribution-summary')).toHaveTextContent(
      /Version A.*12\.40s.*3 wrong clicks.*2 distracting buttons.*1 unclickable spot/i,
    );

    // Switch to Focus Version B
    await user.click(inspectBBtn);
    expect(inspectBBtn).toHaveAttribute('aria-pressed', 'true');
    expect(grid).toHaveAttribute('data-inspected-variant', 'B');
    expect(screen.getByTestId('lens-attribution-summary')).toHaveTextContent(
      /Version B.*3\.15s.*0 wrong clicks/i,
    );
  });
});
