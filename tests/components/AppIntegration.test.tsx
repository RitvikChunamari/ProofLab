import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { PROOFLAB_STORAGE_KEY } from '../../src/storage/sessionStore';

describe('ProofLab App end-to-end integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('shows honest empty state on Results when no sessions exist', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /Results \(0\)/i,
      })
    );

    expect(
      screen.getByRole('heading', { name: /No test results recorded yet/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/0 completed tests/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Try the 2-minute test/i })
    ).toBeInTheDocument();
  });

  it('completes a counterbalanced two-stage experiment, persists across mount, and clears via confirmation', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/?order=AB');

    const { unmount } = render(<App />);

    // Landing -> Try the 2-minute test -> Briefing -> Stage 1 (Variant A blinded as Interface 01)
    await user.click(screen.getByRole('button', { name: /Try the 2-minute test/i }));
    expect(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /^How It Works$/i,
      }),
    ).toBeDisabled();
    await user.click(
      screen.getByRole('button', { name: /Continue to Interface 01/i })
    );
    expect(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /^How It Works$/i,
      }),
    ).toBeDisabled();

    expect(screen.getByRole('heading', { name: /Interface 01/i })).toBeInTheDocument();
    expect(screen.queryByText(/Aura Brew/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Vespera Index/i)).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Start Interface 01/i })
    );

    // Click one decoy and one dead surface on Variant A, then primary target
    await user.click(screen.getByRole('button', { name: /Initiate Ritual/i }));
    await user.click(screen.getByText('Roast Level 02'));
    await user.click(
      screen.getByRole('button', { name: /Order Single 250g Bag \(\$22\)/i })
    );

    // Intermission -> Stage 2 (Variant B blinded as Interface 02)
    expect(
      screen.getByRole('heading', { name: /Interface 01 recorded/i })
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /Continue to Interface 02/i })
    );
    await user.click(
      screen.getByRole('button', { name: /Start Interface 02/i })
    );
    await user.click(
      screen.getByRole('button', { name: /Order 1× 250g Bag — \$22/i })
    );

    // Unblinded Results
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Aura Brew (AI Spectacle Variant)',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Vespera Index (Swiss-Editorial Utility Variant)',
      })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Initiate Ritual/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Roast Level 02/i).length).toBeGreaterThan(0);

    // Verify persistence in localStorage across reload
    unmount();
    window.history.replaceState({}, '', '/results');
    render(<App />);

    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Aura Brew (AI Spectacle Variant)',
      })
    ).toBeInTheDocument();
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('button', { name: /Results \(1\)/i })).toBeInTheDocument();

    // Two-step clear confirmation removes localStorage sessions
    await user.click(screen.getByRole('button', { name: /Clear All Results/i }));
    await user.click(screen.getByRole('button', { name: /Delete Local Results/i }));

    expect(
      screen.getByRole('heading', { name: /No test results recorded yet/i })
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(PROOFLAB_STORAGE_KEY)).toBeNull();
  });

  it('recovers cleanly with warning banner when localStorage contains corrupted JSON', () => {
    window.localStorage.setItem(PROOFLAB_STORAGE_KEY, '{corrupted-json');
    window.history.replaceState({}, '', '/results');

    render(<App />);

    expect(screen.getByRole('status')).toHaveTextContent(
      /Saved local results were unreadable and could not be loaded/i
    );
    expect(
      screen.getByRole('heading', { name: /No test results recorded yet/i })
    ).toBeInTheDocument();
  });

  it('supports Presentation page navigation, header ProofLab return, query param preservation, and persistent participant opinions', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/?order=BA');

    const { unmount } = render(<App />);

    // Plain-English orientation on Overview
    expect(
      screen.getByText(/How the 2-minute test works/i)
    ).toBeInTheDocument();

    // Open How It Works page from Header nav and check query parameter preservation
    await user.click(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /^How It Works$/i,
      })
    );
    expect(window.location.pathname).toBe('/presentation');
    expect(window.location.search).toBe('?order=BA');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Why Pretty Websites Still Confuse People/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/Clear Facts, No Fake Scores/i)).toBeInTheDocument();

    // Return to Overview via ProofLab header button
    await user.click(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /^ProofLab$/i,
      })
    );
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?order=BA');

    // Run full experiment (?order=BA -> Interface 01 = B, Interface 02 = A)
    await user.click(screen.getByRole('button', { name: /Try the 2-minute test/i }));
    expect(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /^How It Works$/i,
      }),
    ).toBeDisabled();
    await user.click(
      screen.getByRole('button', { name: /Continue to Interface 01/i })
    );
    expect(
      within(screen.getByRole('banner')).getByRole('button', {
        name: /^How It Works$/i,
      }),
    ).toBeDisabled();
    await user.click(
      screen.getByRole('button', { name: /Start Interface 01/i })
    );
    await user.click(
      screen.getByRole('button', { name: /Order 1× 250g Bag — \$22/i })
    );
    await user.click(
      screen.getByRole('button', { name: /Continue to Interface 02/i })
    );
    await user.click(
      screen.getByRole('button', { name: /Start Interface 02/i })
    );
    await user.click(
      screen.getByRole('button', { name: /Order Single 250g Bag \(\$22\)/i })
    );

    expect(window.location.pathname).toBe('/results');
    expect(window.location.search).toBe('?order=BA');

    // Save participant opinion and verify persistence across reload
    await user.selectOptions(
      screen.getByLabelText(/Which interface felt easier/i),
      'Interface 01'
    );
    await user.type(
      screen.getByLabelText(/Short reflection/i),
      'Version B order action stood out immediately.'
    );
    await user.click(screen.getByRole('button', { name: /Save Opinion/i }));
    expect(
      screen.getByText(/Version B order action stood out immediately\./i)
    ).toBeInTheDocument();

    unmount();
    window.history.replaceState({}, '', '/results?order=BA');
    render(<App />);
    expect(
      screen.getByText(/Version B order action stood out immediately\./i)
    ).toBeInTheDocument();

    // Return to Overview from Results button
    await user.click(
      screen.getByRole('button', { name: /Return to Overview/i })
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Pretty isn't always easy to use\. ProofLab — See if a website actually works for real people/i,
      })
    ).toBeInTheDocument();

    // Calibration ledger reflects updated session parity (1 prior session -> Order BA) without leaking names
    const ledger = screen.getByTestId('calibration-ledger');
    expect(ledger).toHaveTextContent(/Order BA/i);
    expect(ledger).not.toHaveTextContent(/Aura Brew|Vespera Index/i);
  });

  it('maintains a single persistent ProtocolProgress progressbar node across experiment steps 1 through 4', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/?order=AB');

    render(<App />);

    await user.click(screen.getByRole('button', { name: /Try the 2-minute test/i }));

    const persistentBar = screen.getByRole('progressbar', {
      name: /Experiment protocol progress/i,
    });
    expect(persistentBar).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);

    await user.click(
      screen.getByRole('button', { name: /Continue to Interface 01/i }),
    );
    expect(
      screen.getByRole('progressbar', { name: /Experiment protocol progress/i }),
    ).toBe(persistentBar);
    expect(persistentBar).toHaveAttribute('aria-valuenow', '2');

    await user.click(
      screen.getByRole('button', { name: /Start Interface 01/i }),
    );
    expect(persistentBar).toHaveAttribute('aria-valuenow', '2');

    await user.click(
      screen.getByRole('button', { name: /Order Single 250g Bag \(\$22\)/i }),
    );
    expect(
      screen.getByRole('progressbar', { name: /Experiment protocol progress/i }),
    ).toBe(persistentBar);
    expect(persistentBar).toHaveAttribute('aria-valuenow', '3');
    expect(screen.getByTestId('intermission-status-badge')).toHaveTextContent(
      /Saved/i,
    );

    await user.click(
      screen.getByRole('button', { name: /Continue to Interface 02/i }),
    );
    expect(
      screen.getByRole('progressbar', { name: /Experiment protocol progress/i }),
    ).toBe(persistentBar);
    expect(persistentBar).toHaveAttribute('aria-valuenow', '4');
  });
});
