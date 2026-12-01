// Parede (textura que repete nos dois sentidos, por espelho) e coluna (repete na vertical, por espelho).
const sharp = require('sharp');
const B = 'C:/Users/W10/Documents/Projetos/Fablestack/art/cenario/caverna/bruto/';
const OUT = 'C:/Users/W10/Documents/Projetos/Fablestack/spike-fisica/public/sprites/caverna/';
const load = async (f) => { const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height }; };
const save = (im, f) => sharp(im.d, { raw: { width: im.w, height: im.h, channels: 4 } }).png().toFile(f);
const crop = (im, x0, y0, w, h) => { const d = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) im.d.copy(d, y * w * 4, ((y + y0) * im.w + x0) * 4, ((y + y0) * im.w + x0 + w) * 4); return { d, w, h }; };
const mirrorX = (im) => { const w = im.w * 2, d = Buffer.alloc(w * im.h * 4); for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const s = (y * im.w + x) * 4; im.d.copy(d, (y * w + x) * 4, s, s + 4); im.d.copy(d, (y * w + (w - 1 - x)) * 4, s, s + 4); } return { d, w, h: im.h }; };
const mirrorY = (im) => { const h = im.h * 2, d = Buffer.alloc(im.w * h * 4); for (let y = 0; y < im.h; y++) { im.d.copy(d, y * im.w * 4, y * im.w * 4, (y + 1) * im.w * 4); im.d.copy(d, (h - 1 - y) * im.w * 4, y * im.w * 4, (y + 1) * im.w * 4); } return { d, w: im.w, h }; };
(async () => {
  const p = await load(B + 'parede.png');
  for (let i = 3; i < p.d.length; i += 4) p.d[i] = 255;
  const wall = mirrorY(mirrorX(crop(p, 1, 1, p.w - 2, p.h - 2)));
  await save(wall, OUT + 'parede.png');
  const c = await load(B + 'coluna.png');
  for (let i = 0; i < c.d.length; i += 4) if (c.d[i + 3] <= 127) c.d.fill(0, i, i + 4); else c.d[i + 3] = 255;
  let x0 = c.w, x1 = 0;
  for (let y = 6; y < c.h - 6; y++) for (let x = 0; x < c.w; x++) if (c.d[(y * c.w + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const col = mirrorY(crop(c, x0, 4, x1 - x0 + 1, c.h - 8));
  await save(col, OUT + 'coluna.png');
  console.log('parede', wall.w, wall.h, 'coluna', col.w, col.h);
})();
