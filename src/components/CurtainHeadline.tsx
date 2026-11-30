import type { CSSProperties, ReactNode } from 'react';

export interface CurtainHeadlineLine {
  text: string;
  emphasisWord?: string;
  tone?: 'primary' | 'accent' | 'sub';
}

export interface CurtainHeadlineProps {
  id: string;
  className?: string;
  lines: ReadonlyArray<CurtainHeadlineLine>;
}

/**
 * Original Swiss-poster masked line headline reveal using transform-only CSS masking.
 * Keeps semantic heading text unbroken, readable without JS/animation, gives descenders
 * generous clearance, and renders statically under reduced motion.
 */
export function CurtainHeadline({
  id,
  className = '',
  lines,
}: CurtainHeadlineProps) {
  return (
    <h1 id={id} className={`pl-curtain-headline ${className}`.trim()}>
      {lines.map((line, index) => {
        const toneClass =
          line.tone === 'accent'
            ? 'pl-curtain-line-accent'
            : line.tone === 'sub'
              ? 'pl-curtain-line-sub'
              : 'pl-curtain-line-primary';

        let content: ReactNode = line.text;
        if (line.emphasisWord && line.text.includes(line.emphasisWord)) {
          const splitIndex = line.text.indexOf(line.emphasisWord);
          const before = line.text.slice(0, splitIndex);
          const after = line.text.slice(splitIndex + line.emphasisWord.length);
          content = (
            <>
              {before}
              <span className="pl-curtain-emphasis">{line.emphasisWord}</span>
              {after}
            </>
          );
        }

        return (
          <span key={line.text} className={`pl-curtain-mask ${toneClass}`}>
            <span
              className="pl-curtain-inner"
              style={{ '--pl-line-index': index } as CSSProperties}
            >
              {content}
            </span>
            {index < lines.length - 1 ? ' ' : null}
          </span>
        );
      })}
    </h1>
  );
}
