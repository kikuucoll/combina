/* Celebració de l'exacte (nivells 4 i 5): l'objectiu es desfà en fils dels colors dels savis,
 * que pugen just sobre la targeta dels punts, formen ≈ i es tornen un = daurat just quan el comptador de punts arriba a dalt.
 * Exacte.play(el, {...}) hi posa el dibuix i el so; la targeta només baixa si no hi ha lloc per al signe. Torna false si no es pot (sense WebGL). */
(function (global) {
  'use strict';
  const FRAG = "precision highp float;\nuniform vec2 R, C;          // mida i centre del signe, en píxels\nuniform float S, t, m, k, bg, big;  // escala, temps, transformació 0–1, segons des de l'exacte, entrada, fons, nivell 5\n#define PI 3.14159265\nconst vec3 GOLD = vec3(.902, .722, .361), CHALK = vec3(.925, .91, .875);\nuniform float H; const float TH = .055, LL = .835;   // LL: mitja llargada, amb la proporció del logo (llargada = 2,32 × separació)\nfloat hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }\nfloat hash2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\nfloat cap(vec2 p, float r) { p.x = max(abs(p.x) - (LL - TH), 0.); return length(p) - r; }\nfloat S5(float x) { x = clamp(x, 0., 1.); return x * x * x * (x * (x * 6. - 15.) + 10.); }\nfloat px() { return 1. / S; }\nvec3 tone(vec3 c) { return 1. - exp(-c); }\nvec3 inv(vec3 c) { return -log(1. - min(c, vec3(.985))); }   // color de pantalla → llum\nvoid surt(vec3 c) {\n  c += (hash2(gl_FragCoord.xy + fract(t) * 61.) - .5) / 200. * step(.001, bg);   // gra: evita franges als degradats\n  c = clamp(c, 0., 1.);\n  gl_FragColor = vec4(vec3(.020, .026, .035) * bg + c, max(bg, max(c.r, max(c.g, c.b))));   // opacitat = llum: es veu igual a tots els navegadors\n}\n\nuniform sampler2D N;       // l'objectiu (112), dibuixat\nuniform float hn;          // mitja alçada de les seves xifres\nvec3 savi(float n) {          // Pitàgores, Hipàtia, Arquimedes, Noether, Gauss (colors de medals.js)\n  if (n < .5) return vec3(.929, .910, .863);\n  if (n < 1.5) return vec3(.525, .788, .651);\n  if (n < 2.5) return vec3(.498, .651, .859);\n  if (n < 3.5) return vec3(.725, .765, .816);\n  return vec3(.902, .722, .361);\n}\n// Cada fil és una línia horitzontal de l'objectiu: el número es descabdella en ≈ i, quan els fils coincideixen, és =\nvoid main() {\n  vec2 p = (gl_FragCoord.xy - C) / S;\n  vec3 L = vec3(0.);\n  float fil = exp(-max(k, 0.) * 7.);\n  if (abs(p.y) < 1.25 && fil > .01) {\n    for (int j = 0; j < 2; j++) {\n      float yc = j == 0 ? H : -H;\n      for (int i = 0; i < 26; i++) {\n        float id = float(i) + float(j) * 40.;\n        float a = hash(id + 1.), b = hash(id + 7.7), c = hash(id + 13.1), d = hash(id + 23.9);\n        float sv = mod(float(i), 5.);\n        float q = 1. - S5(m * 1.32 - a * .32);              // cada fil arriba al seu moment; l'últim, a l'exacte\n        float f2 = 1.75 + .12 * sv, w2 = p.x * f2 + t * 1.1 + sv * 1.2566 + float(j) * .9 + (d - .5) * .55;\n        float w1 = PI * p.x / LL + (a - .5) * .30 * q + t * .55 - .40;\n        float A1 = .165 * (.9 + .2 * a), A2 = .125 + .05 * (a - .5);\n        float sep = hn / 26., y0 = hn - sep * (float(j) * 26. + float(i) + .5);\n        float dn = S5((t - .01 - .05 * abs(y0) / hn - .015 * c) / .31);   // 0 = tros de número, 1 = fil\n        float sol = dn * dn * dn;                             // primer es corben juntes; després cada fil fa la seva\n        float y = mix(y0, yc + q * (A2 * sol * sin(w2) - A1 * sin(w1)), dn);\n        float sl = dn * q * (A2 * sol * f2 * cos(w2) - A1 * PI / LL * cos(w1));\n        float dd = abs(p.y - y) / sqrt(1. + sl * sl);\n        float w = mix(.0095, .0095 + .034 * d * d * d, q);   // profunditat de camp\n        float I = .0095 / w * (w * w) / (dd * dd + w * w);\n        I = I * exp(-dd * 9. * (1. - q)) + .012 * exp(-dd * 22.) * q;\n        float qe = 1. - S5((t - .20 - .06 * c) / .24);       // s'estiren i es recullen en un ≈\n        float e = mix(1. + .10 * q * (1. + c), 2.0 + 1.5 * c, qe), so = mix(mix(.05, .34, q), 1.5, qe);\n        I *= smoothstep(e, e - so, abs(p.x) / LL);\n        float puls = pow(.5 + .5 * sin(p.x * 2.1 - t * 4.2 + d * 6.28), 6.);\n        I *= .5 + 1.5 * puls * q + (1. - q) * .25;\n        if (dn < 1.) {                                        // les línies juntes refan el número sencer\n          float lx = p.x * (1. - dn * (.22 + .30 * c)), ly = y0 + clamp(p.y - y, -sep, sep);   // les xifres s'estiren\n          float tinta = texture2D(N, vec2(.5 + lx * S / R.x, .5 + .5 * ly / hn)).a;\n          vec3 tc = mix(CHALK, savi(sv), smoothstep(.25, .8, dn));\n          L += inv(tc * .965) * tinta * max(0., 1. - dd / (sep * (1. + .8 * dn))) * (1. - smoothstep(.35, 1., dn)) / (1. + .8 * dn);\n        }\n        vec3 col = mix(pow(savi(sv), vec3(2.7)) * 1.55, GOLD, S5(m * 1.75 - sv * .17));\n        L += col * I * .30 * smoothstep(.25, 1., dn);\n      }\n    }\n    L *= fil;\n  }\n  // L'instant exacte: la línia finíssima agafa cos\n  if (k > -.12) {\n    float kk = max(k, 0.), gr = 1. - exp(-kk * 9.) * (cos(kk * 11.) + .6 * sin(kk * 11.));\n    float r = mix(.008, TH, clamp(gr, 0., 1.12)), on = smoothstep(-.12, 0., k);\n    float d1 = cap(p - vec2(0., H), r), d2 = cap(p + vec2(0., H), r), d = min(d1, d2);\n    float body = smoothstep(px() * .75, -px() * .75, d) * on;\n    float yy = (p.y > 0. ? p.y - H : p.y + H) / TH;\n    float hot = exp(-kk * 4.2);\n    vec3 cosBar = mix(inv(GOLD * (1. + .07 * yy)), vec3(4.4, 3.3, 2.15), hot);\n    float sweep = exp(-pow((p.x + p.y * .25 - (-1.9 + kk * 3.1)) / .26, 2.));\n    cosBar += inv(CHALK) * .55 * sweep * smoothstep(.15, .4, kk);\n    L = mix(L, cosBar, body);\n    float o = max(d, 0.);\n    float flash = exp(-kk * 3.2) * on;\n    L += (1. - body) * mix(GOLD, vec3(1., .74, .42), flash) * (flash * (.75 * exp(-o * 11.) + .20 * exp(-o * 2.6)) + on * (.085 * exp(-o * 7.) + .035 * exp(-o * 1.7)));\n    float st = exp(-abs(abs(p.y) - H) * 70.) * exp(-abs(p.x) * 1.15) * flash * flash;\n    L += GOLD * st * .5 * big * (1. - body);\n  }\n  surt(tone(L));\n}\n";
  const CFG = { m0: .34, lock: .66, S: [50, 58] };   // segons: es redreça de m0 a lock; a lock és =
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const s5 = x => { x = cl(x); return x * x * x * (x * (x * 6 - 15) + 10); };

  /* ---------- dibuix ---------- */
  let cv = null, gl = null, u = null, mort = false;
  function prepara() {
    if (gl || mort) return !!gl;
    try {
      cv = document.createElement('canvas'); cv.className = 'ex-cv'; cv.setAttribute('aria-hidden', 'true');
      const g = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
      if (!g) throw 0;
      const sh = (ty, src) => { const s = g.createShader(ty); g.shaderSource(s, src); g.compileShader(s); return s; };
      const p = g.createProgram();
      g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
      g.attachShader(p, sh(g.FRAGMENT_SHADER, FRAG));
      g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p);
      if (!g.getProgramParameter(p, g.LINK_STATUS)) throw 0;
      g.useProgram(p);
      u = {}; ['R', 'C', 'S', 't', 'm', 'k', 'bg', 'big', 'H', 'hn', 'N'].forEach(x => { u[x] = g.getUniformLocation(p, x); });
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.uniform1i(u.N, 0); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
      [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]].forEach(x => g.texParameteri(g.TEXTURE_2D, x[0], x[1]));
      cv.addEventListener('webglcontextlost', () => { gl = null; mort = true; });
      gl = g;
    } catch (e) { mort = true; gl = null; }
    return !!gl;
  }

  /* ---------- so: notes desafinades que queden afinades just quan el signe és exacte ---------- */
  let ac = null, bus = null;
  function audio() {
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (!ac) {
      ac = new AC();
      const comp = ac.createDynamicsCompressor(), rv = ac.createConvolver(), wet = ac.createGain();
      bus = ac.createGain(); bus.gain.value = .75; comp.threshold.value = -14; comp.ratio.value = 3; wet.gain.value = .42;
      const N = ac.sampleRate * 2.4 | 0, ir = ac.createBuffer(2, N, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < N; i++) { const a = i / N; y += (Math.random() * 2 - 1 - y) * (.75 - .6 * a); d[i] = y * Math.pow(1 - a, 2.6) * Math.min(1, i / 300); } }
      rv.buffer = ir; bus.connect(comp); bus.connect(rv); rv.connect(wet); wet.connect(comp); comp.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function so(at, n) {
    const c = ac, L = CFG, m0 = at + .02, mm = at + L.m0, lk = at + L.lock, fi = lk + (n === 5 ? 2.2 : 1.4);
    const o1 = c.createGain(); o1.connect(bus);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .4; lp.connect(o1);
    lp.frequency.setValueAtTime(420, m0); lp.frequency.exponentialRampToValueAtTime(1500, lk - .03); lp.frequency.exponentialRampToValueAtTime(5200, lk + .05); lp.frequency.exponentialRampToValueAtTime(700, fi);
    const pan = (node, v) => { if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = v; node.connect(p); return p; } return node; };
    (n === 5 ? [146.83, 220, 293.66, 369.99, 440, 587.33] : [220, 293.66, 369.99, 440]).forEach((f, i) => [-1, 1].forEach((sg, j) => {
      const o = c.createOscillator(), g = c.createGain(), det = sg * (38 + 23 * ((i * 7 + j * 3) % 5)), cur = new Float32Array(64), a = .030 * (1 - i * .07);
      o.type = 'triangle'; o.frequency.value = f;
      for (let q = 0; q < 64; q++) cur[q] = det * (1 - s5(q / 63));
      o.detune.setValueAtTime(det, m0); o.detune.setValueCurveAtTime(cur, mm, lk - mm);
      g.gain.setValueAtTime(.0001, m0); g.gain.exponentialRampToValueAtTime(a * .55, mm + .1); g.gain.exponentialRampToValueAtTime(a, lk - .02);
      g.gain.exponentialRampToValueAtTime(a * 1.35, lk + .03); g.gain.exponentialRampToValueAtTime(.0001, fi);
      o.connect(g); pan(g, sg * (.2 + .12 * i)).connect(lp); o.start(m0); o.stop(fi + .05);
    }));
    const toc = (f, t, d, a, p = 0) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(a, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); pan(g, p).connect(o1); o.start(t); o.stop(t + d + .05); return o; };
    toc(1174.66, lk, n === 5 ? 1.9 : 1.1, .085); toc(1760, lk + .004, 1.3, .045, .25); toc(2349.3, lk + .008, .9, .022, -.25);
    toc(96, lk, .42, n === 5 ? .26 : .15).frequency.exponentialRampToValueAtTime(58, lk + .16);
    if (n === 5) [880, 1174.66, 1479.98].forEach((f, i) => toc(f, lk + .07 + i * .05, 1.1, .020, (i - 1) * .4));
    return o1;
  }

  /* ---------- reproducció ---------- */
  function play(el, o) {
    if (!prepara()) return false;
    const n = o.nivell, big = n === 5, L = CFG;
    el.classList.add('ex'); el.insertBefore(cv, el.firstChild);
    const D = Math.min(2, global.devicePixelRatio || 1), W = el.clientWidth, H = el.clientHeight;
    cv.width = Math.round(W * D); cv.height = Math.round(H * D); gl.viewport(0, 0, cv.width, cv.height);
    // l'objectiu, dibuixat xifra a xifra on és a la pantalla: d'aquí surten els fils
    const re = el.getBoundingClientRect(), tx = document.createElement('canvas'), g2 = tx.getContext('2d');
    let cx = W / 2, cy = H * .4, hn = 1;
    if (o.num) {
      const cs = getComputedStyle(o.num), nd = document.createTreeWalker(o.num, NodeFilter.SHOW_TEXT).nextNode(), rg = document.createRange();
      g2.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      const mt = g2.measureText(nd.data), x = [...nd.data].map((c, i) => { rg.setStart(nd, i); rg.setEnd(nd, i + 1); return rg.getBoundingClientRect(); });
      const base = x[0].top - re.top + mt.fontBoundingBoxAscent, alt = mt.actualBoundingBoxAscent, baix = Math.max(0, mt.actualBoundingBoxDescent);
      hn = (alt + baix) / 2 + 1; cy = base - alt + hn - 1; cx = (x[0].left + x[x.length - 1].right) / 2 - re.left;
      tx.width = cv.width; tx.height = Math.ceil(hn * 2 * D);
      g2.scale(D, D); g2.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; g2.fillStyle = '#fff';
      [...nd.data].forEach((c, i) => g2.fillText(c, x[i].left - re.left - cx + W / 2, base - cy + hn));
      o.num.style.visibility = 'hidden';
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tx);
    // lloc final del signe: centrat i sempre separat de la targeta, sigui quina sigui la pantalla
    const card = el.querySelector('.lf-card'), PROP = H < 480 ? 50 : 64, LLUNY = 150, DALT = H < 480 ? 34 : 124;   // DALT: deixa lloc a l'avís de segell
    let fy = cy;
    if (card) {
      const top = card.offsetTop, baixa = Math.max(0, Math.min(DALT + PROP - top, H - 10 - top - card.offsetHeight));
      if (baixa) card.style.top = baixa + 'px';
      fy = cl(cy, top + baixa - LLUNY, top + baixa - PROP);
      if (Math.hypot(W / 2 - cx, fy - cy) > 30) card.style.animationDelay = '.28s';   // primer marxen els fils, després entra la targeta
    }
    let t0 = performance.now(), a0 = null, sona = null, vib = false, fet = false;
    if (o.so) { try { const c = audio(); if (c && c.state === 'running') { a0 = c.currentTime + .03; sona = so(a0, n); } } catch (e) { a0 = null; } }
    // el dibuix segueix el rellotge del so, però no l'espera mai més de 0,1 s
    const ara = () => { const w = (performance.now() - t0) / 1000; return a0 !== null && ac.state === 'running' ? Math.max(w - .1, ac.currentTime - a0 - (ac.outputLatency || ac.baseLatency || 0)) : w; };
    function pinta(real) {
      const t = real, k = t - L.lock;
      const S = L.S[big ? 1 : 0] * (1 + .05 * (k > 0 ? Math.exp(-k * 9) : s5((k + .3) / .3)));
      gl.uniform1f(u.H, .36); gl.uniform1f(u.bg, 0);
      const v = s5((t - .02) / .46);                       // viatge de l'objectiu al lloc del signe
      gl.uniform2f(u.R, cv.width, cv.height); gl.uniform2f(u.C, (cx + (W / 2 - cx) * v) * D, cv.height - (cy + (fy - cy) * v) * D);
      gl.uniform1f(u.S, S * D); gl.uniform1f(u.hn, hn / S); gl.uniform1f(u.t, t); gl.uniform1f(u.k, k > 0 ? k * 1.8 : k); gl.uniform1f(u.big, big ? 1 : .35);
      gl.uniform1f(u.m, cl((t - L.m0) / (L.lock - L.m0)));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    (function bucle() {
      if (!el.isConnected || !gl) { if (sona && !fet) { fet = true; sona.gain.setTargetAtTime(0, ac.currentTime, .25); } return; }   // el so s'apaga suaument en sortir
      const T = Math.max(0, ara());
      if (!vib && T >= L.lock) { vib = true; if (o.vibra) o.vibra(big ? [14, 45, 30] : 18); }
      pinta(T);
      requestAnimationFrame(bucle);
    })();
    return true;
  }
  // En començar el nivell: tot a punt (dibuix i so) perquè en validar no hi hagi cap espera
  function aPunt() {
    if (!prepara()) return;
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish();
    const ua = navigator.userActivation;
    const so = () => { try { audio(); } catch (e) { /* sense àudio */ } };
    if (!ua || ua.hasBeenActive) so(); else document.addEventListener('click', so, { once: true });   // pàgina acabada d'obrir: al primer toc
  }
  global.Exacte = { prepara: aPunt, play };
})(window);
