import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '../../src/App';
import globalCss from '../../src/styles/global.css?raw';
import heroCss from '../../src/styles/hero.css?raw';
import runnerCss from '../../src/styles/runner.css?raw';
import resultsCss from '../../src/styles/results.css?raw';
import auditsCss from '../../src/styles/audits.css?raw';
import pageAuditCss from '../../src/styles/page-audit.css?raw';

describe('ProofLab boot smoke check', () => {
  it('renders the ProofLab banner landmark and heading', () => {
    render(<App />);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /Find what makes a page hard to use/i })).toBeInTheDocument();
  });

  it('enforces design-token purity with zero raw hex/rgb literals outside tokens.css and defines :active press feedback', () => {
    const stylesheets: Array<[string, string]> = [
      ['global.css', globalCss],
      ['hero.css', heroCss],
      ['runner.css', runnerCss],
      ['results.css', resultsCss],
      ['audits.css', auditsCss],
      ['page-audit.css', pageAuditCss],
    ];
    const rawColorPattern = /#[0-9a-fA-F]{3,8}\b|rgba?\(/g;

    for (const [fileName, content] of stylesheets) {
      const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '');
      const matches = stripped.match(rawColorPattern) ?? [];
      expect(
        matches,
        `${fileName} contains hardcoded color literals outside tokens.css: ${matches.join(', ')}`
      ).toEqual([]);
    }

    expect(globalCss).toMatch(/\.pl-btn:active/);
  });
});
