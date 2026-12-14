'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { checkSeo } = require('../src/seo');
const { checkCss } = require('../src/css-checks');
const { checkAccessibility } = require('../src/accessibility');
const { loadTarget } = require('../src/load');

test('SEO находит отсутствие description, alt и запрет индексации', () => {
  const dom = new JSDOM('<html lang="ru"><head><title>Тест</title><meta name="robots" content="noindex"></head><body><h1>Тест</h1><img src="a.webp"></body></html>');
  const rows = checkSeo(dom.window.document);
  for (const id of ['description', 'image-alt', 'indexing']) {
    assert.equal(rows.find(r => r.id === id).status, 'warn');
  }
  dom.window.close();
});

test('PostCSS разбирает var, многострочный hsl, rgb и #fff; формулы библиотечные', async () => {
  const css = ':root { --fg: #fff; --bg: rgb(0, 0, 0); } body { color: var(--fg); background-color: var(--bg); } .bad { color: hsl(0,\n0%, 50%); background: #888; }';
  const result = await checkCss(css);
  const body = result.pairs.find(p => p.selector === 'body');
  assert.ok(body.ratio > 20.9);
  assert.ok(Math.abs(body.apcaLc) > 100);
  assert.equal(result.pairs.find(p => p.selector === '.bad').wcagNormal, 'fail');
});

test('Тёмная и светлая палитры считаются отдельно', async () => {
  const result = await checkCss(':root {--fg:#fff;--bg:#000} [data-theme="light"] {--fg:#888;--bg:#888} body{color:var(--fg);background:var(--bg)}');
  assert.ok(result.pairs.find(p => p.theme === 'default').ratio > 20);
  assert.equal(result.pairs.find(p => p.theme === 'light').ratio, 1);
});

test('Прозрачный цвет не выдаётся за проверенную непрозрачную пару', async () => {
  const result = await checkCss('a{color:rgba(0,0,0,.5);background:#fff}');
  assert.equal(result.pairs.length, 0);
  assert.equal(result.skipped, 1);
});

test('axe находит кнопку без имени и неизвестную ARIA-роль', async () => {
  const result = await checkAccessibility('<!doctype html><html lang="ru"><head><title>Тест</title></head><body><main><h1>Тест</h1><button></button><div role="nonsense">Текст</div></main></body></html>');
  assert.ok(result.violations.some(v => v.id === 'button-name'));
  assert.ok(result.violations.some(v => v.id === 'aria-roles'));
});

test('Несуществующий путь вызывает понятную ошибку', async () => {
  await assert.rejects(loadTarget('./missing-portfolio-file.html'), /ENOENT/);
});
