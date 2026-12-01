// alarga a base (173 -> 197 px) duplicando colunas em dois trechos da rocha, sem mexer nos ossos do centro
const sharp = require('sharp');
const B = 'C:/Users/W10/Documents/Projetos/Fablestack/art/cenario/caverna/base/';
const OUT = 'C:/Users/W10/Documents/Projetos/Fablestack/spike-fisica/public/sprites/caverna/base.png';
(async () => {
  const { data: d, info } = await sharp(B + 'final.png').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const map = [];
  const seg = (a, b, n) => { for (let i = 0; i < n; i++) map.push(a + Math.floor((i * (b - a)) / n)); };
  seg(0, 6, 6); seg(6, 26, 32); seg(26, 147, 121); seg(147, 167, 32); seg(167, W, W - 167);
  const NW = map.length, o = Buffer.alloc(NW * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < NW; x++) d.copy(o, (y * NW + x) * 4, (y * W + map[x]) * 4, (y * W + map[x]) * 4 + 4);
  for (let i = 0; i < o.length; i += 4) if (o[i + 3] <= 127) o.fill(0, i, i + 4); else o[i + 3] = 255;
  await sharp(o, { raw: { width: NW, height: H, channels: 4 } }).png().toFile(OUT);
  await sharp(OUT).resize(NW * 3, H * 3, { kernel: 'nearest' }).flatten({ background: '#3a3a8a' }).toFile('../base-larga.png');
  console.log(NW, H);
})();
