'use strict';

function checkSeo(document) {
  const rows = [];
  const add = (id, ok, text) => rows.push({ id, group: 'SEO', status: ok ? 'pass' : 'warn', text });
  const content = (selector) => document.querySelector(selector)?.getAttribute('content')?.trim() || '';
  const title = document.title.trim();
  const description = content('meta[name="description"]');
  add('title', !!title, title ? `Title: ${title}` : 'Добавьте название страницы в title.');
  add('description', !!description, description ? `Description: ${description}` : 'Добавьте meta description: кратко опишите услуги и специализацию.');
  if (title) add('title-length', title.length >= 15 && title.length <= 70, `Длина title: ${title.length}. Диапазон 15–70 — ориентир, а не правило поисковика.`);
  if (description) add('description-length', description.length >= 70 && description.length <= 180, `Длина description: ${description.length}. Диапазон 70–180 — ориентир для описания.`);
  const h1 = document.querySelectorAll('h1');
  add('h1', h1.length === 1 && !!h1[0].textContent.trim(), `Заголовков h1: ${h1.length}. Для учебного проекта рекомендуем один понятный главный заголовок.`);
  const images = [...document.querySelectorAll('img')];
  const missing = images.filter(img => !img.hasAttribute('alt'));
  add('image-alt', !missing.length, `Картинок без alt: ${missing.length} из ${images.length}. Декоративным нужен пустой alt.`);
  add('lang', !!document.documentElement.lang, `Язык документа: ${document.documentElement.lang || 'не указан'}.`);
  add('viewport', /width\s*=\s*device-width/i.test(content('meta[name="viewport"]')), 'Viewport должен содержать width=device-width. Саму адаптивность проверяйте в браузере.');
  const robots = content('meta[name="robots"]');
  add('indexing', !/(?:^|[\s,])(noindex|none)(?:$|[\s,])/i.test(robots), robots ? `Meta robots: ${robots}` : 'В HTML нет запрета индексации. HTTP-заголовок X-Robots-Tag и robots.txt здесь не проверяются.');
  const canonical = document.querySelector('link[rel~="canonical"]')?.getAttribute('href');
  add('canonical', !!canonical && /^https?:\/\//i.test(canonical), canonical ? `Canonical: ${canonical}` : 'Рекомендуется абсолютная canonical-ссылка на основную версию страницы.');
  for (const property of ['og:title', 'og:description', 'og:image']) {
    add(property, !!content(`meta[property="${property}"]`), `${property}: ${content(`meta[property="${property}"]`) || 'не указан'}. Open Graph улучшает карточку ссылки, это не прямой фактор ранжирования.`);
  }
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')];
  const jumps = headings.filter((h, i) => i > 0 && Number(h.tagName[1]) > Number(headings[i - 1].tagName[1]) + 1).length;
  add('headings', jumps === 0, `Пропусков уровней заголовков: ${jumps}.`);
  return rows;
}

module.exports = { checkSeo };
