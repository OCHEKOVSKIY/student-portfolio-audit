'use strict';
const { JSDOM } = require('jsdom');
const axe = require('axe-core');

async function checkAccessibility(html) {
  // Скрипты проверяемого сайта не выполняются. Запускаем только код axe.
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  try {
    dom.window.eval(axe.source);
    const result = await dom.window.axe.run(dom.window.document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
      rules: { 'color-contrast': { enabled: false } },
    });
    return {
      violations: result.violations.map(item => ({
        id: item.id,
        impact: item.impact,
        description: item.help,
        helpUrl: item.helpUrl,
        nodes: item.nodes.map(node => ({ target: node.target, message: node.failureSummary })),
      })),
      incomplete: result.incomplete.map(item => ({ id: item.id, description: item.help })),
      passed: result.passes.length,
    };
  } finally {
    dom.window.close();
  }
}

module.exports = { checkAccessibility };
