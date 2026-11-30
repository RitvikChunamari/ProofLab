import type { VariantId } from './types';

export interface StudyVariantDefinition<TId extends VariantId = VariantId> {
  readonly id: TId;
  readonly name: string;
  readonly summary: string;
}

export interface StudyDefinition {
  readonly studyId: string;
  readonly title: string;
  readonly taskPrompt: string;
  readonly methodologicalCaveat: string;
  readonly variants: {
    readonly A: StudyVariantDefinition<'A'>;
    readonly B: StudyVariantDefinition<'B'>;
  };
}

export const VESPERA_STUDY: StudyDefinition = {
  studyId: 'vespera-espresso-v1',
  title: 'Vespera Roasters — Single-Origin Espresso Order',
  taskPrompt:
    'You want to buy a single 250g bag of Ethiopian Yirgacheffe (Whole Bean) as a one-time purchase (not a recurring subscription). Find and activate the action that places this one-time order.',
  methodologicalCaveat:
    'Task completion, elapsed time, and error clicks measure goal efficiency and click friction for this specific prompt; they do not capture all dimensions of UX quality.',
  variants: {
    A: {
      id: 'A',
      name: 'Aura Brew (AI Spectacle Variant)',
      summary:
        'Glassmorphic hero with competing poetic CTAs, a pre-selected recurring subscription toggle, and decorative metadata badges styled like interactive chips.',
    },
    B: {
      id: 'B',
      name: 'Vespera Index (Swiss-Editorial Utility Variant)',
      summary:
        'Swiss-editorial specification layout with explicit one-time purchase default, scannable product table, and one high-contrast primary order control.',
    },
  },
} as const;
