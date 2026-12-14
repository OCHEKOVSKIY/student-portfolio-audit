'use strict';
const postcss = require('postcss');
const customProperties = require('postcss-custom-properties');
const contrast = require('wcag-contrast');
const { colord, extend } = require('colord');
extend([require('colord/plugins/names')]);

async function checkCss(css) {
  const root = postcss.parse(css);
  const themes = new Map([['default', []]]);
  const variables = [];
  root.walkDecls(declaration => {
    if (declaration.prop.startsWith('--')) variables.push({ name: declaration.prop, value: declaration.value });
  });
  // PostCSS разбирает CSS; здесь распознаётся только имя переключаемой темы.
  const themeName = selector => /^\[data-theme=["']?([\w-]+)["']?\]$/.exec(selector)?.[1];
  root.walkRules(rule => {
    const name = themeName(rule.selector);
    if (name && !rule.parent.type.includes('atrule')) themes.set(name, rule.nodes.filter(n => n.type === 'decl'));
  });
  const { calcAPCA, fontLookupAPCA } = await import('apca-w3');
  const pairs = [];
  let skipped = 0;
  for (const [theme, overrides] of themes) {
    const copy = root.clone();
    copy.walkRules(rule => { if (themeName(rule.selector)) rule.remove(); });
    const palette = postcss.rule({ selector: ':root' });
    overrides.forEach(d => palette.append(d.clone()));
    copy.append(palette);
    const processed = await postcss([customProperties({ preserve: false })]).process(copy, { from: undefined });
    processed.root.walkRules(rule => {
      const declarations = {};
      rule.nodes.filter(n => n.type === 'decl').forEach(d => { declarations[d.prop] = d.value; });
      const foreground = declarations.color;
      const background = declarations['background-color'] || declarations.background;
      if (!foreground || !background) return;
      const text = colord(foreground);
      const back = colord(background);
      if (!text.isValid() || !back.isValid() || text.alpha() !== 1 || back.alpha() !== 1 || declarations['background-image']) {
        skipped++;
        return;
      }
      const a = text.toRgb(), b = back.toRgb();
      const ratio = contrast.rgb([a.r, a.g, a.b], [b.r, b.g, b.b]);
      const apcaLc = calcAPCA(text.toHex(), back.toHex());
      const fonts = fontLookupAPCA(apcaLc);
      pairs.push({
        selector: rule.selector, theme, text: text.toHex(), background: back.toHex(),
        ratio, wcagNormal: ratio >= 4.5 ? 'pass' : 'fail',
        wcagLarge: ratio >= 3 ? 'pass' : 'fail', aaaNormal: ratio >= 7,
        apcaLc, apcaFont400: fonts[4], apcaFont700: fonts[7],
      });
    });
  }
  return { variables, pairs, skipped };
}

module.exports = { checkCss };
