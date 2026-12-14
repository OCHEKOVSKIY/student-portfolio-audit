'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

async function readResource(url) {
  if (url.protocol === 'file:') return fs.readFile(fileURLToPath(url));
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Поддерживаются только файлы, HTTP и HTTPS.');
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url.href}`);
  return Buffer.from(await response.arrayBuffer());
}

async function loadTarget(target) {
  if (/^https?:\/\//i.test(target)) {
    const response = await fetch(target, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { url: new URL(response.url), html: await response.text() };
  }
  const local = path.resolve(target);
  const info = await fs.stat(local);
  const url = pathToFileURL(info.isDirectory() ? path.join(local, 'index.html') : local);
  return { url, html: (await readResource(url)).toString('utf8') };
}

async function loadResources(document) {
  const urls = new Map();
  document.querySelectorAll('link[rel~="stylesheet"],script[src],img[src]').forEach(element => {
    const value = element.getAttribute('src') || element.getAttribute('href');
    if (!value || value.startsWith('data:')) return;
    try {
      const url = new URL(value, document.baseURI);
      if (['file:', 'http:', 'https:'].includes(url.protocol)) urls.set(url.href, { url, css: element.tagName === 'LINK' });
    } catch { /* некорректный адрес отразится в отчёте */ }
  });
  const all = [...urls.values()];
  const resources = [];
  // Не запускаем сразу сотню запросов; для учебного сайта достаточно пяти.
  for (let i = 0; i < Math.min(all.length, 100); i += 5) {
    const batch = await Promise.all(all.slice(i, Math.min(i + 5, 100)).map(async item => {
      try {
        const bytes = await readResource(item.url);
        return { url: item.url.href, size: bytes.length, css: item.css ? bytes.toString('utf8') : null };
      } catch (error) {
        return { url: item.url.href, error: error.message };
      }
    }));
    resources.push(...batch);
  }
  return { resources, omitted: Math.max(0, all.length - 100) };
}

module.exports = { loadTarget, loadResources };
