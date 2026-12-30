import { animateRoom } from './station-motion.js';

// Anchor the lights and radio trace in the painting's native coordinates.
export function drawStation(c, w, h, image, state, time, energy, gold, mint) {
  // Fit the whole room in landscape. Portrait recordings follow the pianist.
  const portrait = h > w;
  const scale = portrait ? h / image.height : Math.min(w / image.width, h / image.height);
  const xOffset = portrait ? Math.min(0, w / 2 - 470 * scale) : (w - image.width * scale) / 2;
  const opacity = c.globalAlpha;
  c.save();
  c.fillStyle = '#0e0c1a';
  c.fillRect(0, 0, w, h);
  c.translate(xOffset, (h - image.height * scale) / 2);
  c.scale(scale, scale);
  c.drawImage(image, 0, 0);
  c.globalCompositeOperation = 'screen';
  function glow(x, y, radius, power, sprite = gold) {
    c.globalAlpha = opacity * Math.min(1, power);
    c.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  }

  const pulse = Math.min(1, energy * .55 + state.onset);
  glow(312, 408, 32 + pulse * 50, pulse);
  glow(410, 368, 35 + pulse * 55, pulse, mint);
  glow(295, 299, 160, .08 + energy * state.bass);
  glow(1198, 615, 62, energy * state.bass);
  for (let i = 0; i < 3; i++) glow(1253 + 39 * i, 700, 36, Math.max(0, energy * 2 - i * .5));
  const stars = [[219,94],[374,153],[418,21],[587,53],[612,9],[704,100],[717,33],[935,42],[1080,43]];
  stars.forEach(([x,y], i) => {
    const twinkle = (.5 + .5 * Math.sin(time * (1 + i * .13) + i * 9)) ** 4;
    glow(x, y, 18 + pulse * 30, twinkle * (.42 + energy), mint);
  });

  // The scope is a synthesized trace driven by loudness and spectral balance.
  glow(1430, 597, 146, .08 + energy * .26, mint);
  c.globalAlpha = opacity * .9;
  c.beginPath();
  for (let x = 0; x <= 216; x++) {
    const u = x / 216;
    const phase = u * Math.PI * (5 + state.brightness * 12) - time * 6;
    const wave = Math.sin(phase) + .35 * Math.sin(phase * 2.5 + time);
    const y = 597 + Math.sin(Math.PI * u) * (2 + 33 * pulse) * wave;
    c.lineTo(1322 + x, y);
  }
  c.strokeStyle = '#90ffda';
  c.shadowColor = '#41ffd2';
  c.shadowBlur = 9;
  c.lineWidth = 3;
  c.stroke();
  c.shadowBlur = 0;
  c.globalCompositeOperation = 'source-over';
  animateRoom(c, state, time, pulse, opacity);
  c.restore();
}
