// Exporta os sprites da caverna para public/sprites/caverna (recortes, emendas por espelho, folhas).
const sharp = require('sharp');
const fs = require('fs');
const B = 'C:/Users/W10/Documents/Projetos/Fablestack/art/cenario/caverna/';
const OUT = 'C:/Users/W10/Documents/Projetos/Fablestack/spike-fisica/public/sprites/caverna/';
const meta = {};

const load = async (f) => {
  const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] <= 127) data.fill(0, i, i + 4); else data[i + 3] = 255;
  return { d: data, w: info.width, h: info.height };
};
const save = (im, f) => sharp(im.d, { raw: { width: im.w, height: im.h, channels: 4 } }).png().toFile(f);
const bbox = (im, x0 = 0, x1 = im.w - 1) => {
  let a = im.w, b = -1, c = im.h, e = -1;
  for (let y = 0; y < im.h; y++) for (let x = x0; x <= x1; x++) if (im.d[(y * im.w + x) * 4 + 3]) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); e = Math.max(e, y); }
  return { x0: a, x1: b, y0: c, y1: e };
};
const crop = (im, x0, y0, w, h) => {
  const d = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) im.d.copy(d, y * w * 4, ((y + y0) * im.w + x0) * 4, ((y + y0) * im.w + x0 + w) * 4);
  return { d, w, h };
};
const trim = (im) => { const b = bbox(im); return crop(im, b.x0, b.y0, b.x1 - b.x0 + 1, b.y1 - b.y0 + 1); };
/** imagem + ela espelhada ao lado: emenda perfeita nas duas junções */
const mirror = (im) => {
  const w = im.w * 2, d = Buffer.alloc(w * im.h * 4);
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) {
    const s = (y * im.w + x) * 4;
    im.d.copy(d, (y * w + x) * 4, s, s + 4);
    im.d.copy(d, (y * w + (w - 1 - x)) * 4, s, s + 4);
  }
  return { d, w, h: im.h };
};
const sheet = (frames) => {
  const w = frames[0].w, h = frames[0].h, d = Buffer.alloc(w * frames.length * h * 4);
  frames.forEach((f, k) => { for (let y = 0; y < h; y++) f.d.copy(d, (y * w * frames.length + k * w) * 4, y * w * 4, (y + 1) * w * 4); });
  return { d, w: w * frames.length, h };
};
/** remove ilhas de pixels pequenas (faíscas soltas) */
const despeckle = (im, min) => {
  const lab = new Int32Array(im.w * im.h).fill(-1);
  for (let s = 0; s < im.w * im.h; s++) {
    if (lab[s] >= 0 || !im.d[s * 4 + 3]) continue;
    const st = [s], px = []; lab[s] = s;
    while (st.length) {
      const p = st.pop(); px.push(p);
      const x = p % im.w, y = (p / im.w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= im.w || ny >= im.h) continue;
        const q = ny * im.w + nx; if (lab[q] < 0 && im.d[q * 4 + 3]) { lab[q] = s; st.push(q); }
      }
    }
    if (px.length < min) for (const p of px) im.d.fill(0, p * 4, p * 4 + 4);
  }
  return im;
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // base da torre
  const base = await load(B + 'base/final.png');
  await save(base, OUT + 'base.png');
  meta.base = [base.w, base.h];

  // estacas: recorte vertical + espelho
  let es = await load(B + 'bruto/estacas.png');
  let b = bbox(es);
  es = mirror(crop(es, b.x0 + 2, b.y0, b.x1 - b.x0 + 1 - 4, b.y1 - b.y0 + 1));
  await save(es, OUT + 'estacas.png');
  meta.estacas = [es.w, es.h];

  // estalactites: miolo (sem as pontas arredondadas da laje) + espelho
  let st = await load(B + 'bruto/estalactites.png');
  b = bbox(st);
  st = mirror(crop(st, b.x0 + 14, b.y0, b.x1 - b.x0 + 1 - 28, b.y1 - b.y0 + 1));
  await save(st, OUT + 'estalactites.png');
  meta.estalactites = [st.w, st.h];

  // presas: separa pelas colunas vazias
  const pr = await load(B + 'bruto/presas.png');
  const cols = [];
  for (let x = 0; x < pr.w; x++) { let any = false; for (let y = 0; y < pr.h; y++) if (pr.d[(y * pr.w + x) * 4 + 3]) { any = true; break; } cols.push(any); }
  const runs = [];
  for (let x = 0, s = -1; x <= pr.w; x++) { if (x < pr.w && cols[x]) { if (s < 0) s = x; } else if (s >= 0) { if (x - s > 8) runs.push([s, x - 1]); s = -1; } }
  meta.presas = [];
  for (let i = 0; i < runs.length; i++) {
    const bb = bbox(pr, runs[i][0], runs[i][1]);
    const p = crop(pr, bb.x0, bb.y0, bb.x1 - bb.x0 + 1, bb.y1 - bb.y0 + 1);
    await save(p, OUT + 'presa-' + 'abc'[i] + '.png');
    meta.presas.push([p.w, p.h]);
  }

  // fósseis
  for (const f of ['cranio', 'espinha', 'garra']) {
    const im = trim(despeckle(await load(B + 'bruto/' + f + '.png'), 12));
    await save(im, OUT + 'fossil-' + f + '.png');
    meta['fossil-' + f] = [im.w, im.h];
  }

  // chamas: 7 quadros, sem a última linha/coluna com pixel branco, espelhados
  const ch = [];
  for (let k = 0; k < 7; k++) {
    const im = despeckle(await load(B + 'chamas/' + k + '.png'), 6);
    const c = crop(im, 1, 0, im.w - 2, im.h - 1);
    ch.push(mirror(c));
  }
  const cs = sheet(ch);
  await save(cs, OUT + 'chamas.png');
  meta.chamas = [ch[0].w, ch[0].h, 7];

  // morcego: 10 quadros; olhos sempre acesos (órbitas escuras fechadas dentro do crânio viram ciano)
  const mo = [];
  for (let k = 0; k < 10; k++) {
    const im = despeckle(await load(B + 'morcego/' + k + '.png'), 8);
    const dark = (i) => im.d[i + 3] && im.d[i] < 70 && im.d[i + 1] < 70 && im.d[i + 2] < 110;
    const cream = (i) => im.d[i + 3] && im.d[i] > 190 && im.d[i + 1] > 170 && im.d[i + 2] > 140;
    const seen = new Uint8Array(im.w * im.h);
    for (let s = 0; s < im.w * im.h; s++) {
      if (seen[s] || !dark(s * 4)) continue;
      const st2 = [s], px = []; seen[s] = 1; let border = 0, creamN = 0;
      while (st2.length) {
        const p = st2.pop(); px.push(p);
        const x = p % im.w, y = (p / im.w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= im.w || ny >= im.h) { border++; continue; }
          const q = ny * im.w + nx;
          if (!im.d[q * 4 + 3]) border++;
          else if (dark(q * 4)) { if (!seen[q]) { seen[q] = 1; st2.push(q); } }
          else if (cream(q * 4)) creamN++;
        }
      }
      const ys = px.map((p) => (p / im.w) | 0), y0 = Math.min(...ys);
      // órbita: mancha escura fechada, cercada de osso, na metade de cima do quadro
      if (!border && px.length >= 6 && px.length <= 20 && creamN >= px.length * 0.6 && y0 < 34) {
        for (const p of px) im.d.set([110, 235, 255, 255], p * 4);
        process.stdout.write(`olho q${k}:${px.length} `);
      }
    }
    mo.push(im);
  }
  await save(sheet(mo), OUT + 'morcego.png');
  meta.morcego = [64, 64, 10];
  console.log('\n' + JSON.stringify(meta));
})();
