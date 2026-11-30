import { useRef, type MouseEvent } from 'react';
import { classifySpecimenInteraction } from '../domain/experimentEngine';
import type {
  IncorrectClickEvent,
  InputMethod,
  VariantId,
} from '../domain/types';
import { VariantAuraBrew } from './VariantAuraBrew';
import { VariantVesperaIndex } from './VariantVesperaIndex';
import '../styles/specimens.css';

export interface SpecimenStageProps {
  variantId: VariantId;
  isActive: boolean;
  isSubmitting?: boolean;
  onPrimaryGoalActivated: (method: InputMethod) => void;
  onIncorrectClick: (
    event: Omit<IncorrectClickEvent, 'id' | 'timestampOffsetMs'>,
  ) => void;
}

/**
 * Isolated specimen viewport that renders Variant A or B and captures
 * declarative DOM telemetry via `classifySpecimenInteraction`.
 */
export function SpecimenStage({
  variantId,
  isActive,
  isSubmitting = false,
  onPrimaryGoalActivated,
  onIncorrectClick,
}: SpecimenStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const isInteractive = isActive && !isSubmitting;

  function handleClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!isInteractive || !stageRef.current) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const classification = classifySpecimenInteraction(
      event.target,
      stageRef.current,
      event.detail,
    );

    if (classification.kind === 'primary-goal') {
      onPrimaryGoalActivated(classification.inputMethod);
      return;
    }

    if (classification.kind === 'incorrect') {
      onIncorrectClick({
        category: classification.category,
        targetId: classification.targetId,
        label: classification.label,
        reason: classification.reason,
        inputMethod: classification.inputMethod,
      });
    }
  }

  return (
    <div
      ref={stageRef}
      className={`pl-specimen-stage ${
        isInteractive
          ? 'pl-specimen-stage--active'
          : 'pl-specimen-stage--inactive'
      }`}
      data-testid="specimen-stage"
      data-prooflab-stage-active={isInteractive ? 'true' : 'false'}
      aria-disabled={isInteractive ? undefined : 'true'}
      aria-busy={isSubmitting ? 'true' : undefined}
      onClickCapture={handleClickCapture}
    >
      {variantId === 'A' ? (
        <VariantAuraBrew isInteractive={isInteractive} />
      ) : (
        <VariantVesperaIndex isInteractive={isInteractive} />
      )}
    </div>
  );
}
