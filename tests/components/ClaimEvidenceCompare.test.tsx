import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ClaimEvidenceCompare } from '../../src/components/ClaimEvidenceCompare';

describe('ClaimEvidenceCompare interactive preview', () => {
  it('renders accessible slider with obvious labels and zero spoiled variant names or invented outcomes', () => {
    const { container } = render(<ClaimEvidenceCompare />);

    const slider = screen.getByRole('slider', {
      name: /Compare Flashy Design and Clear Design/i,
    });
    expect(slider).toHaveAttribute('aria-valuemin', '0');
    expect(slider).toHaveAttribute('aria-valuemax', '100');
    expect(slider).toHaveAttribute('aria-valuenow', '52');

    expect(
      screen.getByText(/Interactive Preview · Not the Timed Test/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ProofLab never guesses winners ahead of time/i),
    ).toBeInTheDocument();

    // Preserves pre-experiment blinding: no Aura Brew / Vespera Index / exact task button copy
    expect(container.textContent).not.toMatch(/Aura Brew/i);
    expect(container.textContent).not.toMatch(/Vespera Index/i);
    expect(container.textContent).not.toMatch(/Order Single 250g Bag/i);
    expect(container.textContent).not.toMatch(/Order 1× 250g Bag/i);
  });

  it('supports keyboard Arrow, Shift+Arrow, Home, and End navigation', () => {
    render(<ClaimEvidenceCompare defaultValue={50} />);

    const slider = screen.getByRole('slider');
    slider.focus();

    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider).toHaveAttribute('aria-valuenow', '55');

    fireEvent.keyDown(slider, { key: 'ArrowLeft', shiftKey: true });
    expect(slider).toHaveAttribute('aria-valuenow', '40');

    fireEvent.keyDown(slider, { key: 'End' });
    expect(slider).toHaveAttribute('aria-valuenow', '100');
    expect(slider.style.getPropertyValue('--pl-compare-pos')).toBe('100%');

    fireEvent.keyDown(slider, { key: 'Home' });
    expect(slider).toHaveAttribute('aria-valuenow', '0');
    expect(slider.style.getPropertyValue('--pl-compare-pos')).toBe('0%');
  });
});
