const fs = require('fs');
const path = require('path');
const { fileURLToPath, pathToFileURL } = require('url');
const target = process.argv[2];
if (!target) { console.log('Использование: node audit.js <папка, HTML-файл или URL>'); process.exit(1); }
const results = [];
function add(group, ok, text) { results.push({ group, ok, text }); }
function attrs(text) {
  const out = {};
  for (const m of text.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return out;
}
function displayUrl(url) { return url.protocol === 'file:' ? path.relative(process.cwd(), fileURLToPath(url)) : url.href; }
function escape(text) { return String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
async function load(url) {
  if (url.protocol === 'file:') return fs.promises.readFile(fileURLToPath(url));
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
function contrast(a, b) {
  function light(hex) {
    if (hex.length === 4) hex = '#' + [...hex.slice(1)].map(c => c + c).join('');
    const c = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return .2126*c[0]+.7152*c[1]+.0722*c[2];
  }
  const [hi,lo] = [light(a), light(b)].sort((x,y) => y-x);
  return (hi+.05)/(lo+.05);
}
async function main() {
  let url;
  if (/^https?:\/\//i.test(target)) url = new URL(target);
  else { const p = path.resolve(target); url = pathToFileURL(fs.statSync(p).isDirectory() ? path.join(p,'index.html') : p); }
  const bytes = await load(url), html = bytes.toString('utf8');
  const markup = html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, m => m.replace(/>[^]*?</,'><'));
  const tags = [...markup.matchAll(/<([a-z][\w:-]*)\b([^>]*)>/gi)].map(m => ({ name:m[1].toLowerCase(), a:attrs(m[2]) }));
  const all = name => tags.filter(t => t.name === name);
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1].trim() || '';
  const desc = all('meta').find(t => (t.a.name || '').toLowerCase() === 'description')?.a.content?.trim() || '';
  add('SEO',!!title,title ? `Title: ${title}` : 'Нет заполненного title.');
  add('SEO',!!desc,desc ? `Description: ${desc}` : 'Нет meta description.');
  const headings = tags.filter(t => /^h[1-6]$/.test(t.name));
  const count = all('h1').length;
  add('SEO',count === 1,`Заголовков h1: ${count} (обычно нужен один).`);
  const images = all('img'), missing = images.filter(t => !('alt' in t.a)).length;
  add('SEO',missing === 0,`Картинок без alt: ${missing} из ${images.length}.`);
  for (const prop of ['og:title','og:description','og:image']) {
    const found = all('meta').some(t => (t.a.property || '').toLowerCase() === prop && !!t.a.content?.trim());
    add('SEO',found,found ? `${prop} указан.` : `Нет ${prop}.`);
  }
  const lang = all('html')[0]?.a.lang?.trim();
  add('Доступность',!!lang,lang ? `Язык страницы: ${lang}.` : 'Укажите lang у html.');
  let jumps = 0;
  for (let i=1;i<headings.length;i++) if (+headings[i].name[1] > +headings[i-1].name[1]+1) jumps++;
  add('Доступность',jumps===0,`Пропусков уровней заголовков: ${jumps}.`);
  const aria = tags.filter(t => Object.keys(t.a).some(a => a.startsWith('aria-'))).length;
  add('Доступность',true,`Элементов с aria-атрибутами: ${aria}. Подписи и управление с клавиатуры проверьте вручную.`);
  const pairs = tags.map(t => t.a.style || '').map(s => {
    const a = s.match(/(?:^|;)\s*color\s*:\s*(#[\da-f]{3}(?:[\da-f]{3})?)(?:\s*;|\s*$)/i)?.[1];
    const b = s.match(/(?:^|;)\s*background(?:-color)?\s*:\s*(#[\da-f]{3}(?:[\da-f]{3})?)(?:\s*;|\s*$)/i)?.[1];
    return a && b ? contrast(a,b) : null;
  }).filter(v => v !== null);
  const low = pairs.filter(v => v < 4.5).length;
  add('Доступность',low===0,`Контраст: проверено пар HEX-цветов в inline-стилях: ${pairs.length}; ниже 4.5:1 — ${low}. Остальное проверьте вручную.`);
  const unsafe = all('a').filter(t => t.a.target?.toLowerCase()==='_blank' && !(t.a.rel||'').toLowerCase().split(/\s+/).includes('noopener'));
  add('Безопасность',unsafe.length===0,`Ссылок target="_blank" без rel="noopener": ${unsafe.length}.`);
  const http = tags.filter(t => Object.values(t.a).some(v => /^http:\/\//i.test(v)));
  add('Безопасность',http.length===0,`Элементов со ссылками HTTP без шифрования: ${http.length}.`);
  const refs = [];
  for (const tag of tags) {
    let ref = tag.name==='script' || tag.name==='img' ? tag.a.src : tag.name==='link' && /(?:^|\s)stylesheet(?:\s|$)/i.test(tag.a.rel||'') ? tag.a.href : null;
    if (ref && !/^(data:|#)/i.test(ref)) try { let item = new URL(ref,url); if (['file:','http:','https:'].includes(item.protocol)) refs.push(item); } catch {}
  }
  const unique = [...new Map(refs.map(u => [u.href,u])).values()];
  add('Производительность',true,`В HTML найдено ресурсов: ${refs.length}, уникальных адресов: ${unique.length}. Это приблизительное число запросов, без ресурсов из CSS и JavaScript.`);
  let total=bytes.length;
  add('Производительность',true,`HTML: ${(bytes.length/1024).toFixed(1)} КБ.`);
  for (const item of unique) try { const data=await load(item); total+=data.length; add('Производительность',true,`${displayUrl(item)}: ${(data.length/1024).toFixed(1)} КБ.`); } catch(e) { add('Производительность',false,`Не удалось получить ${displayUrl(item)}: ${e.message}`); }
  add('Производительность',total <= 1048576,`Размер доступных проверенных файлов: ${(total/1024).toFixed(1)} КБ.`);
  const groups = [...new Set(results.map(r => r.group))];
  for (const group of groups) { console.log(`\n${group}`); for (const item of results.filter(r => r.group===group)) console.log(`${item.ok?'✓':'!'} ${item.text}`); }
  const sections=groups.map(g=>`<section><h2>${escape(g)}</h2>${results.filter(r=>r.group===g).map(r=>`<div class="item ${r.ok?'ok':'warn'}"><b>${r.ok?'✓':'!'}</b><span>${escape(r.text)}</span></div>`).join('')}</section>`).join('');
  fs.writeFileSync('report.html',`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Отчёт аудита</title><style>body{font:16px/1.5 Arial;background:#f2f5f8;color:#21313c;padding:24px}main{max-width:850px;margin:auto}h1{margin-bottom:5px}.intro{color:#5d7180;overflow-wrap:anywhere}section{background:white;border-radius:12px;padding:20px;margin:18px 0;box-shadow:0 2px 12px #2030400d}h2{font-size:20px;margin:0 0 12px}.item{display:flex;gap:12px;border-top:1px solid #edf0f2;padding:10px 0;overflow-wrap:anywhere}.ok b{color:#29825b}.warn b{color:#c1771c}.note{font-size:14px;color:#647987}</style></head><body><main><h1>Отчёт аудита портфолио</h1><p class="intro">${escape(displayUrl(url))}</p><p class="note">Упрощённая проверка исходного HTML. Отчёт не заменяет проверку в браузере и Lighthouse.</p>${sections}</main></body></html>`);
  console.log('\nОтчёт сохранён: report.html');
}
main().catch(e => { console.error(`Ошибка: ${e.message}`); process.exitCode=1; });
