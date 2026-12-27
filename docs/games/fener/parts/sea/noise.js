// One tileable 512x512 texture that everything in the water is made of:
// rg = slope of the wave field, b = its height, a = broken rock facets.
export function makeTexture(gl) {
  const N = 512, M = N - 1, h = new Float32Array(N * N), c = new Float32Array(N * N);
  let s = 20261227; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const lut = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) lut[i] = Math.exp(1.7 * (Math.sin(i / 4096 * Math.PI * 2) - 1));
  for (let w = 0; w < 34; w++) {
    const len = 2 + Math.pow(rnd(), 1.5) * 17, a = 0.55 + (rnd() + rnd() - 1) * 1.15;
    const kx = Math.round(Math.cos(a) * len), ky = Math.round(Math.sin(a) * len); if (!kx && !ky) continue;
    const amp = 1 / Math.pow(Math.hypot(kx, ky), 1.05), ph = rnd() * 4096 | 0;
    const bx = Math.round(rnd() * 4 - 2), by = Math.round(rnd() * 4 - 2), bp = rnd() * 6.28;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const bend = lutSin[(bx * x + by * y) * 8 + (bp * 651 | 0) & 4095] * 420;
        h[y * N + x] += amp * lut[((kx * x + ky * y) * 8 + ph + bend) & 4095];
      }
    }
  }
  for (const [cells, amp] of [[9, 1], [23, 0.42]]) {
    const px = [], py = [], v = [], tx = [], ty = [];
    for (let i = 0; i < cells * cells; i++) { px.push(rnd()); py.push(rnd()); v.push(rnd()); tx.push(rnd() * 2 - 1); ty.push(rnd() * 2 - 1); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x / N * cells, fy = y / N * cells, ix = fx | 0, iy = fy | 0; let best = 9, val = 0;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        const k = (iy + j + cells) % cells * cells + (ix + i + cells) % cells, dx = ix + i + px[k] - fx, dy = iy + j + py[k] - fy, d = dx * dx + dy * dy;
        if (d < best) { best = d; val = v[k] * 0.55 + (dx * tx[k] + dy * ty[k]) * 0.6 + 0.35 - Math.sqrt(d) * 0.35; }
      }
      c[y * N + x] += val * amp;
    }
  }
  const norm = a => { let m = 0, q = 0; for (const v of a) m += v; m /= a.length; for (const v of a) q += (v - m) ** 2; q = Math.sqrt(q / a.length); return [m, q]; };
  const [hm, hq] = norm(h), [cm, cq] = norm(c), gx = new Float32Array(N * N), gy = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    gx[y * N + x] = h[y * N + ((x + 1) & M)] - h[y * N + ((x - 1) & M)];
    gy[y * N + x] = h[((y + 1) & M) * N + x] - h[((y - 1) & M) * N + x];
  }
  const gq = Math.max(norm(gx)[1], norm(gy)[1]), out = new Uint8Array(N * N * 4), b = v => Math.max(0, Math.min(255, 127.5 + v * 127.5));
  for (let i = 0; i < N * N; i++) { out[i * 4] = b(gx[i] / gq / 3.2); out[i * 4 + 1] = b(gy[i] / gq / 3.2); out[i * 4 + 2] = b((h[i] - hm) / hq / 3); out[i * 4 + 3] = b((c[i] - cm) / cq / 2.6); }
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, out); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return t;
}
const lutSin = new Float32Array(4096); for (let i = 0; i < 4096; i++) lutSin[i] = Math.sin(i / 4096 * Math.PI * 2);
