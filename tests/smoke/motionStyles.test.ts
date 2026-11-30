import { describe, expect, it } from 'vitest';
import tokensCss from '../../src/styles/tokens.css?raw';
import globalCss from '../../src/styles/global.css?raw';
import runnerCss from '../../src/styles/runner.css?raw';
import resultsCss from '../../src/styles/results.css?raw';

describe('Motion & Interactive Craft Stylesheet Contract', () => {
  it('defines semantic motion curves and collapses duration tokens under reduced-motion preferences', () => {
    expect(tokensCss).toContain('--pl-ease-out');
    expect(tokensCss).toContain('--pl-duration-enter');
    expect(tokensCss).toContain('--pl-duration-reveal');
    expect(tokensCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(tokensCss).toContain("[data-reduce-motion='true']");
  });

  it('guards button hover effects behind @media (hover: hover) and defines touch manipulation & loading states', () => {
    expect(globalCss).toContain('touch-action: manipulation');
    expect(globalCss).toContain('-webkit-tap-highlight-color: transparent');
    expect(globalCss).toContain('@media (hover: hover)');
    expect(globalCss).toContain("[aria-busy='true']");
    expect(runnerCss).toContain('@media (hover: hover)');
    expect(runnerCss).toContain(
      ".pl-btn.pl-btn-ghost.pl-motion-toggle[aria-pressed='true']",
    );
    expect(resultsCss).toContain('@media (hover: hover)');
    expect(resultsCss).toContain('pl-speed-bar-reveal');
  });
});
