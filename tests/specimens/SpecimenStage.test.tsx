// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SpecimenStage } from '../../src/specimens/SpecimenStage';

afterEach(() => {
  cleanup();
});

describe('SpecimenStage', () => {
  describe('Variant A (Aura Brew)', () => {
    it('renders exactly one primary-goal target scoped inside Variant A', () => {
      const { container } = render(
        <SpecimenStage
          variantId="A"
          isActive={true}
          onPrimaryGoalActivated={vi.fn()}
          onIncorrectClick={vi.fn()}
        />,
      );

      const stage = screen.getByTestId('specimen-stage');
      expect(stage.classList.contains('pl-specimen-stage')).toBe(true);
      expect(container.querySelector('.specimen-aura-brew')).not.toBeNull();
      expect(container.querySelector('.specimen-vespera-index')).toBeNull();

      const primaryTargets = container.querySelectorAll(
        '[data-prooflab-target="primary-goal"]',
      );
      expect(primaryTargets).toHaveLength(1);
      expect(primaryTargets[0]?.textContent?.trim()).toBe(
        'Order Single 250g Bag ($22)',
      );
    });

    it('records decoy telemetry and honest inline notices for Variant A competing CTAs', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      const { container } = render(
        <SpecimenStage
          variantId="A"
          isActive={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const ritualBtn = container.querySelector(
        '[data-prooflab-distractor="poetic-ritual-cta"]',
      );
      expect(ritualBtn).not.toBeNull();
      fireEvent.click(ritualBtn!, { detail: 1 });

      expect(onIncorrectClick).toHaveBeenNthCalledWith(1, {
        category: 'decoy',
        targetId: 'poetic-ritual-cta',
        label: 'Initiate Ritual',
        reason: 'Poetic CTA label does not clarify purchase type or product',
        inputMethod: 'pointer',
      });
      expect(
        screen.getByText(
          /Opens sensory tasting notes preview — does not place an order\./i,
        ),
      ).not.toBeNull();

      const reserveBtn = container.querySelector(
        '[data-prooflab-distractor="reserve-club-cta"]',
      );
      expect(reserveBtn).not.toBeNull();
      fireEvent.click(reserveBtn!, { detail: 1 });

      expect(onIncorrectClick).toHaveBeenNthCalledWith(2, {
        category: 'decoy',
        targetId: 'reserve-club-cta',
        label: 'Unlock Reserve Club',
        reason: 'Membership upsell mimics the primary checkout action',
        inputMethod: 'pointer',
      });

      const subscriptionBtn = container.querySelector(
        '[data-prooflab-distractor="subscription-trap-cta"]',
      );
      expect(subscriptionBtn).not.toBeNull();
      fireEvent.click(subscriptionBtn!, { detail: 1 });

      expect(onIncorrectClick).toHaveBeenNthCalledWith(3, {
        category: 'decoy',
        targetId: 'subscription-trap-cta',
        label: 'Subscribe & Save',
        reason:
          'Pre-selected recurring subscription CTA competes with one-time purchase',
        inputMethod: 'pointer',
      });

      expect(onPrimaryGoalActivated).not.toHaveBeenCalled();
    });

    it('records dead-surface telemetry for decorative non-interactive badges in Variant A', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      const { container } = render(
        <SpecimenStage
          variantId="A"
          isActive={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const roastPill = container.querySelector(
        '[data-prooflab-surface="roast-pill"]',
      );
      expect(roastPill).not.toBeNull();
      expect(roastPill?.tagName).toBe('SPAN');
      fireEvent.click(roastPill!, { detail: 1 });

      expect(onIncorrectClick).toHaveBeenNthCalledWith(1, {
        category: 'dead-surface',
        targetId: 'roast-pill',
        label: 'Roast Level 02',
        reason:
          'Decorative metadata badge visually resembles an interactive filter chip',
        inputMethod: 'pointer',
      });

      const directTradePill = container.querySelector(
        '[data-prooflab-surface="direct-trade-pill"]',
      );
      expect(directTradePill).not.toBeNull();
      expect(directTradePill?.tagName).toBe('SPAN');
      fireEvent.click(directTradePill!, { detail: 1 });

      expect(onIncorrectClick).toHaveBeenNthCalledWith(2, {
        category: 'dead-surface',
        targetId: 'direct-trade-pill',
        label: 'Direct Trade',
        reason:
          'Decorative origin badge looks clickable without interactive affordance',
        inputMethod: 'pointer',
      });

      expect(onPrimaryGoalActivated).not.toHaveBeenCalled();
    });

    it('updates the grind selector honestly without recording an incorrect click', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      render(
        <SpecimenStage
          variantId="A"
          isActive={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const grindLabel = screen.getByText(/Grind Selection/i);
      fireEvent.click(grindLabel, { detail: 1 });

      const grindSelect = screen.getByLabelText(/Grind/i) as HTMLSelectElement;
      expect(grindSelect.value).toBe('Whole Bean');

      fireEvent.click(grindSelect, { detail: 1 });
      fireEvent.change(grindSelect, { target: { value: 'Espresso Fine' } });

      expect(grindSelect.value).toBe('Espresso Fine');
      expect(onIncorrectClick).not.toHaveBeenCalled();
      expect(onPrimaryGoalActivated).not.toHaveBeenCalled();
    });

    it('records unlinked-surface dead-surface telemetry when clicking static text inside the specimen', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      render(
        <SpecimenStage
          variantId="A"
          isActive={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const titleHeading = screen.getByRole('heading', {
        name: /Ethiopian Yirgacheffe/i,
      });
      fireEvent.click(titleHeading, { detail: 1 });

      expect(onIncorrectClick).toHaveBeenCalledTimes(1);
      expect(onIncorrectClick).toHaveBeenCalledWith({
        category: 'dead-surface',
        targetId: 'unlinked-surface',
        label: 'Ethiopian Yirgacheffe',
        reason: 'Clicked non-interactive surface while looking for the order control',
        inputMethod: 'pointer',
      });
      expect(onPrimaryGoalActivated).not.toHaveBeenCalled();
    });

    it('activates primary-goal in Variant A via pointer click', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      const { container } = render(
        <SpecimenStage
          variantId="A"
          isActive={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const primaryBtn = container.querySelector(
        '[data-prooflab-target="primary-goal"]',
      );
      expect(primaryBtn).not.toBeNull();
      fireEvent.click(primaryBtn!, { detail: 1 });

      expect(onPrimaryGoalActivated).toHaveBeenCalledTimes(1);
      expect(onPrimaryGoalActivated).toHaveBeenCalledWith('pointer');
      expect(onIncorrectClick).not.toHaveBeenCalled();
    });
  });

  describe('Variant B (Vespera Index)', () => {
    it('renders structured specs, one primary-goal button, and activates via keyboard Enter (detail: 0)', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      const { container } = render(
        <SpecimenStage
          variantId="B"
          isActive={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      expect(container.querySelector('.specimen-vespera-index')).not.toBeNull();
      expect(container.querySelector('.specimen-aura-brew')).toBeNull();

      expect(screen.getByText(/Yirgacheffe, Ethiopia/i)).not.toBeNull();
      expect(screen.getByText(/Whole Bean/i)).not.toBeNull();
      expect(screen.getByText(/Light-Medium/i)).not.toBeNull();

      const primaryTargets = container.querySelectorAll(
        '[data-prooflab-target="primary-goal"]',
      );
      expect(primaryTargets).toHaveLength(1);
      expect(primaryTargets[0]?.textContent?.trim()).toBe(
        'Order 1× 250g Bag — $22',
      );

      const primaryBtn = primaryTargets[0] as HTMLButtonElement;
      primaryBtn.focus();
      fireEvent.keyDown(primaryBtn, { key: 'Enter', code: 'Enter' });
      fireEvent.click(primaryBtn, { detail: 0 });

      expect(onPrimaryGoalActivated).toHaveBeenCalledTimes(1);
      expect(onPrimaryGoalActivated).toHaveBeenCalledWith('keyboard');
      expect(onIncorrectClick).not.toHaveBeenCalled();
    });

    it('records decoy telemetry when clicking secondary subscription navigation in Variant B', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      const { container } = render(
        <SpecimenStage
          variantId="B"
          isActive={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const subscriptionLink = container.querySelector(
        '[data-prooflab-distractor="subscription-plan-link"]',
      );
      expect(subscriptionLink).not.toBeNull();
      fireEvent.click(subscriptionLink!, { detail: 1 });

      expect(onIncorrectClick).toHaveBeenCalledTimes(1);
      expect(onIncorrectClick).toHaveBeenCalledWith({
        category: 'decoy',
        targetId: 'subscription-plan-link',
        label: 'View monthly subscription plans',
        reason: 'Secondary subscription navigation',
        inputMethod: 'pointer',
      });
      expect(onPrimaryGoalActivated).not.toHaveBeenCalled();
    });
  });

  describe('Inactive & Submitting Suppression', () => {
    it('suppresses all primary-goal and incorrect telemetry when isActive={false}', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      const { container } = render(
        <SpecimenStage
          variantId="A"
          isActive={false}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const stage = screen.getByTestId('specimen-stage');
      expect(stage.getAttribute('aria-disabled')).toBe('true');
      expect(stage.getAttribute('data-prooflab-stage-active')).toBe('false');

      const primaryBtn = container.querySelector(
        '[data-prooflab-target="primary-goal"]',
      );
      const ritualBtn = container.querySelector(
        '[data-prooflab-distractor="poetic-ritual-cta"]',
      );
      const roastPill = container.querySelector(
        '[data-prooflab-surface="roast-pill"]',
      );

      fireEvent.click(primaryBtn!, { detail: 1 });
      fireEvent.click(ritualBtn!, { detail: 1 });
      fireEvent.click(roastPill!, { detail: 1 });

      expect(onPrimaryGoalActivated).not.toHaveBeenCalled();
      expect(onIncorrectClick).not.toHaveBeenCalled();
      expect(
        screen.queryByText(
          /Opens sensory tasting notes preview — does not place an order\./i,
        ),
      ).toBeNull();
    });

    it('suppresses duplicate submissions when isSubmitting={true}', () => {
      const onPrimaryGoalActivated = vi.fn();
      const onIncorrectClick = vi.fn();

      const { container } = render(
        <SpecimenStage
          variantId="B"
          isActive={true}
          isSubmitting={true}
          onPrimaryGoalActivated={onPrimaryGoalActivated}
          onIncorrectClick={onIncorrectClick}
        />,
      );

      const stage = screen.getByTestId('specimen-stage');
      expect(stage.getAttribute('aria-busy')).toBe('true');
      expect(stage.getAttribute('data-prooflab-stage-active')).toBe('false');

      const primaryBtn = container.querySelector(
        '[data-prooflab-target="primary-goal"]',
      );
      fireEvent.click(primaryBtn!, { detail: 1 });

      expect(onPrimaryGoalActivated).not.toHaveBeenCalled();
      expect(onIncorrectClick).not.toHaveBeenCalled();
    });
  });
});
