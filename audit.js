'use strict';
const fs = require('node:fs/promises');
const { JSDOM } = require('jsdom');
const { loadTarget, loadResources } = require('./src/load');
const { checkSeo } = require('./src/seo');
const { checkAccessibility } = require('./src/accessibility');
const { checkCss } = require('./src/css-checks');
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function main() {
  const target = process.argv[2];
  if (!target) throw new Error('Укажите папку, HTML-файл или URL. Например: npm run audit -- portfolio');
  const { url, html } = await loadTarget(target);
  const dom = new JSDOM(html, { url: url.href });
  try {
    const seo = checkSeo(dom.window.document);
    const accessibility = await checkAccessibility(html);
    const { resources, omitted } = await loadResources(dom.window.document);
    let css = [...dom.window.document.querySelectorAll('style')].map(e => e.textContent).join('\n');
    css += '\n' + resources.filter(r => r.css).map(r => r.css).join('\n');
    // Inline-стили также разбирает PostCSS, а не регулярное выражение.
    dom.window.document.querySelectorAll('[style]').forEach((el, index) => {
      css += `\n.inline-${index} { ${el.getAttribute('style')} }`;
    });
    let colors;
    try { colors = await checkCss(css); }
    catch (error) { colors = { pairs: [], variables: [], skipped: 0, error: error.message }; }
    const rows = seo.map(r => `<li class="${r.status}">${escape(r.text)}</li>`).join('');
    const issues = accessibility.violations.map(v => `<li><strong>${escape(v.description)}</strong> (${escape(v.id)}, ${escape(v.impact)})<ul>${v.nodes.map(n => `<li>${escape(n.target.join(' '))}: ${escape(n.message || '')}</li>`).join('')}</ul><a href="${escape(v.helpUrl)}">Описание проверки</a></li>`).join('');
    const pairs = colors.pairs.map(p => `<tr><td>${escape(p.theme)}</td><td>${escape(p.selector)}</td><td>${escape(p.text)} / ${escape(p.background)}</td><td>${p.ratio.toFixed(2)}:1</td><td>${p.wcagNormal === 'pass' ? 'Да' : 'Нет'}</td><td>${p.wcagLarge === 'pass' ? 'Да' : 'Нет'}</td><td>${p.apcaLc.toFixed(1)}</td></tr>`).join('');
    const resourceRows = resources.map(r => `<li>${escape(r.url)}: ${r.error ? 'не загружен — ' + escape(r.error) : (r.size / 1024).toFixed(1) + ' КБ'}</li>`).join('');
    const report = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Отчёт проверки портфолио</title><style>body{font:16px/1.5 Arial,sans-serif;background:#f2f5f8;color:#21313c;padding:24px}main{max-width:1000px;margin:auto}section{background:white;border-radius:10px;padding:20px;margin:18px 0;overflow:auto}li{margin:8px 0;overflow-wrap:anywhere}.warn{color:#8a4c00}.pass{color:#21683f}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:8px;text-align:left}small{color:#526570}</style></head><body><main><h1>Проверка портфолио</h1><p>${escape(url.href)}</p><p>Учебная автоматическая проверка. Она не гарантирует позиции сайта в поиске.</p><section><h2>SEO</h2><ul>${rows}</ul></section><section><h2>Доступность: axe-core</h2><p>Нарушений: ${accessibility.violations.length}, пройдено правил: ${accessibility.passed}, требуют ручной проверки: ${accessibility.incomplete.length}.</p><ul>${issues || '<li>Автоматических нарушений не найдено.</li>'}</ul><p>Требуют ручной проверки: ${escape(accessibility.incomplete.map(i => i.id).join(', ') || 'нет в результатах axe')}.</p></section><section><h2>Контраст CSS</h2><p>Проверяются только пары color и background в одном CSS-правиле, без прозрачности, градиентов и изображений. Это не вычисленные стили страницы. WCAG AA: обычный текст ≥ 4,5:1, крупный ≥ 3:1. APCA Lc — дополнительное значение, не оценка соответствия WCAG.</p><p>Найдено CSS-переменных: ${colors.variables.length}; пар: ${colors.pairs.length}; пропущено неподходящих пар: ${colors.skipped}.${colors.error ? ' Ошибка разбора CSS: ' + escape(colors.error) : ''}</p><table><thead><tr><th>Тема</th><th>Правило</th><th>Текст / фон</th><th>WCAG</th><th>AA обычный</th><th>AA крупный</th><th>APCA Lc</th></tr></thead><tbody>${pairs || '<tr><td colspan="7">Подходящих пар не найдено; нужна проверка в браузере.</td></tr>'}</tbody></table></section><section><h2>Ресурсы</h2><p>Размеры отдельных файлов из HTML, не скорость загрузки и не Core Web Vitals. Ресурсы внутри CSS и JavaScript не учитываются. Пропущено из-за ограничения: ${omitted}.</p><ul>${resourceRows}</ul></section><p><small>axe в jsdom не проверяет визуальный контраст; скрипты сайта не выполняются. Проверьте адаптивность, индексацию и скорость дополнительно в браузере, Search Console и Lighthouse.</small></p></main></body></html>`;
    await fs.writeFile('report.html', report);
    console.log(`Проверено: ${url.href}\nSEO замечаний: ${seo.filter(r => r.status === 'warn').length}\naxe нарушений: ${accessibility.violations.length}; требуют ручной проверки: ${accessibility.incomplete.length}\nКонтрастных пар: ${colors.pairs.length}; пропущено: ${colors.skipped}\nОтчёт: report.html`);
  } finally { dom.window.close(); }
}
main().catch(error => { console.error('Ошибка:', error.message); process.exitCode = 1; });
