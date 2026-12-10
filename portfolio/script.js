// Точки и линии напоминают связи между идеями и технологиями.
const canvas = document.querySelector('#network');
const ctx = canvas.getContext('2d');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let points = [];
let width = 0;
let height = 0;
let frame;

function resize() {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const count = Math.min(75, Math.max(25, Math.round(width * height / 18000)));
  points = Array.from({ length: count }, () => ({
    x: Math.random() * width, y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5
  }));
  draw();
}
function draw() {
  cancelAnimationFrame(frame);
  ctx.clearRect(0, 0, width, height);
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!reduceMotion.matches) {
      point.x += point.vx; point.y += point.vy;
      if (point.x < 0 || point.x > width) point.vx *= -1;
      if (point.y < 0 || point.y > height) point.vy *= -1;
    }
    ctx.fillStyle = '#c6f07a';
    ctx.beginPath(); ctx.arc(point.x, point.y, 2, 0, Math.PI * 2); ctx.fill();
    for (let j = i + 1; j < points.length; j++) {
      const other = points[j];
      const distance = Math.hypot(point.x - other.x, point.y - other.y);
      if (distance < 150) {
        ctx.strokeStyle = `rgba(174, 231, 125, ${(1 - distance / 150) * 0.35})`;
        ctx.beginPath(); ctx.moveTo(point.x, point.y); ctx.lineTo(other.x, other.y); ctx.stroke();
      }
    }
  }
  if (!reduceMotion.matches) frame = requestAnimationFrame(draw);
}
window.addEventListener('resize', resize);
reduceMotion.addEventListener('change', resize);
resize();
