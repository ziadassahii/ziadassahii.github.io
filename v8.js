/* brief-v8 preview helpers — lives only inside design/brief-v8/ */
(function () {
  'use strict';
  var root = document.documentElement;
  /* The base fx-intro is back on (booted from <head>, lifted by site.js) — nothing here
     touches fx-boot / hero-in, so there is still exactly one intro on the page. */
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* =====================================================================
     1. GRAINIENT — samouly.dev-style WebGL2 flowing gradient + film grain
        (5-colour OKLab ramp, drifting noise field, directional lighting,
         half-res field pass + full-res grain pass, pointer stir / click twirl)
     ===================================================================== */
  (function grainient() {
    /* phones get the same grainient as desktop: resize() caps DPR and runs the field
       pass at quarter res on small screens; the CSS fallback (.v8-no-webgl) still
       takes over when WebGL2 is unavailable */
    var canvas = document.createElement('canvas');
    canvas.id = 'v8-bg';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(canvas, document.body.firstChild);
    var gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) { root.classList.add('v8-no-webgl'); return; }

    var VS = [
      '#version 300 es',
      'out vec2 vUv;',
      'void main() {',
      '  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));',
      '  vUv = p;',
      '  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);',
      '}'
    ].join('\n');

    /* field pass — exact structure of samouly.dev grainient field shader */
    var FIELD_FS = `#version 300 es
precision mediump float;
uniform float uAspect, uTime, uExtent, uSettle, uReveal;
uniform vec2 uDir;
uniform vec3 uRamp[5];
uniform int uStirCount, uTwirlCount;
uniform vec4 uStir[24], uTwirl[4], uOcclude;
uniform float uStirWeight[24];
in vec2 vUv;
out vec4 outColor;

vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return 0.5 + 0.5 * mix(
    mix(dot(hash2(i), f), dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash2(i + 1.0), f - 1.0), u.x),
    u.y
  );
}
vec2 drift(vec2 p, float t) {
  vec2 w1 = vec2(noise(p * 0.85 + vec2(t * 0.11, t * 0.07)), noise(p * 0.85 + vec2(4.1, 1.7) - vec2(t * 0.08, t * 0.12)));
  vec2 w2 = vec2(noise(p * 1.55 + w1 * 1.8 + vec2(1.3, 7.1) + t * 0.05), noise(p * 1.55 + w1 * 1.8 + vec2(6.4, 2.2) - t * 0.06));
  return (w1 - 0.5) * 1.1 + (w2 - 0.5) * 0.55;
}
float coord(vec2 p) {
  vec2 q = p / 1.05 + vec2(-uDir.y, uDir.x) * uTime * 0.45;
  return dot(p + drift(q + vec2(4.438, 2.674), uTime) * 0.9975 * uSettle, uDir) / uExtent + 0.5;
}
vec3 labToRgb(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  if (vUv.x > uOcclude.x && vUv.x < uOcclude.z && vUv.y < uOcclude.w) discard;
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  for (int i = 0; i < 24; i++) {
    if (i >= uStirCount) break;
    float w = uStirWeight[i];
    if (w <= 0.0) continue;
    vec2 d = p - uStir[i].xy;
    p -= uStir[i].zw * w * exp(-dot(d, d) / 0.07);
  }
  for (int i = 0; i < 4; i++) {
    if (i >= uTwirlCount) break;
    float angle = uTwirl[i].z;
    if (angle == 0.0) continue;
    vec2 d = p - uTwirl[i].xy;
    float r2 = dot(d, d), rad = uTwirl[i].w, falloff = exp(-r2 / (rad * rad));
    float a = angle * falloff, c = cos(a), s = sin(a);
    float splash = sin(sqrt(r2) * 16.0 - rad * 18.0) * falloff * 0.008 * angle;
    p = uTwirl[i].xy + mat2(c, -s, s, c) * d + normalize(d + 0.0001) * splash;
  }
  float raw = coord(p), s = clamp(raw, 0.0, 1.0), scaled = s * 4.0;
  int idx = int(min(floor(scaled), 3.0));
  float f = scaled - float(idx);
  vec3 lab = mix(uRamp[idx], uRamp[idx + 1], smoothstep(0.0, 1.0, f));
  vec2 grad = vec2(dFdx(raw), dFdy(raw)) / max(vec2(dFdx(p.x), dFdy(p.y)), vec2(0.0005));
  vec3 normal = normalize(vec3(-(grad * sin(3.14159265 * s) * 1.52), 1.0));
  vec3 light = normalize(vec3(-uDir.y, uDir.x, 1.2));
  float diffuse = dot(normal, light) - light.z;
  lab = uRamp[0] + (lab - uRamp[0]) * (1.0 + (diffuse * 0.35 + max(diffuse, 0.0) * diffuse * 0.6) * 0.38);
  lab = mix(uRamp[0], lab, smoothstep(0.0, 1.0, uReveal * 1.5 - length(vUv - 0.5) * 0.6));
  outColor = vec4(encode(labToRgb(lab)), 1.0);
}`;

    /* film-grain composite pass — exact structure of samouly.dev grain pass */
    var COMP_FS = `#version 300 es
precision mediump float;
uniform sampler2D uField;
uniform float uGrainSize, uFrame;
uniform vec4 uOcclude;
in vec2 vUv;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  if (vUv.x > uOcclude.x && vUv.x < uOcclude.z && vUv.y < uOcclude.w) discard;
  vec3 color = texture(uField, vUv).rgb;
  vec2 pixel = floor(gl_FragCoord.xy / max(uGrainSize, 0.5)) + uFrame * vec2(17.0, 59.0);
  float grain = hash(pixel) + hash(pixel + 7.13) - 1.0;
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  outColor = vec4(clamp(color + grain * 0.085 * (0.45 + 2.2 * luma * (1.0 - luma)), 0.0, 1.0), 1.0);
}`;

    function compile(type, src) {
      var sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (window.console) console.warn('[v8-bg] shader:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }
    function makeProgram(fsSrc, names) {
      var vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) return null;
      var prog = gl.createProgram();
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        if (window.console) console.warn('[v8-bg] link:', gl.getProgramInfoLog(prog));
        gl.deleteProgram(prog);
        return null;
      }
      var u = {};
      names.forEach(function (n) { u[n] = gl.getUniformLocation(prog, n); });
      return { program: prog, u: u };
    }

    var fieldP = null, compP = null, vao = null, ftex = null, fbo = null;
    function build() {
      fieldP = makeProgram(FIELD_FS, ['uAspect', 'uTime', 'uExtent', 'uSettle', 'uReveal', 'uDir', 'uRamp', 'uStirCount', 'uTwirlCount', 'uStir', 'uTwirl', 'uOcclude', 'uStirWeight']);
      compP = makeProgram(COMP_FS, ['uField', 'uGrainSize', 'uFrame', 'uOcclude']);
      if (!fieldP || !compP) return false;
      vao = gl.createVertexArray();
      ftex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, ftex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      fbo = gl.createFramebuffer();
      return true;
    }
    if (!build()) { gl = null; root.classList.add('v8-no-webgl'); return; }

    /* ---- colour ramps: oxblood / wine / plum / ember, converted to OKLab ---- */
    function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    function oklab(rgb) {
      var r = srgbToLin(rgb[0] / 255), g = srgbToLin(rgb[1] / 255), b = srgbToLin(rgb[2] / 255);
      var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
      ];
    }
    /* dark ramp: one family only — deep oxblood → wine → lighter rose (no blue, plum or ember) */
    var DARK_SRGB = [[18, 7, 12], [42, 12, 23], [68, 18, 33], [96, 26, 44], [128, 38, 58]];
    var labDark = DARK_SRGB.map(oklab);
    /* light ramp: slightly darkened warm paper → blush → dusty rose → deeper rose, so the motion reads on light too */
    var LIGHT_SRGB = [[243, 232, 225], [234, 213, 205], [220, 186, 178], [202, 154, 148], [230, 194, 178]];
    var labLight = LIGHT_SRGB.map(oklab);
    function flatten(arr) {
      var out = new Float32Array(arr.length * 3);
      for (var i = 0; i < arr.length; i++) { out[i * 3] = arr[i][0]; out[i * 3 + 1] = arr[i][1]; out[i * 3 + 2] = arr[i][2]; }
      return out;
    }
    var rampDark = flatten(labDark), rampLight = flatten(labLight);
    var isLight = root.getAttribute('data-theme') === 'light';
    var rampCur = new Float32Array(isLight ? rampLight : rampDark);
    var rampFrom = new Float32Array(rampCur), rampTo = new Float32Array(rampCur), rampMix = 1;

    /* ---- state ---- */
    var W = 1, H = 1, dpr = 1, fw = 0, fh = 0;
    var REVEAL_LIGHT = 0.6, REVEAL_DARK = 0.8;
    var revealTarget = isLight ? REVEAL_LIGHT : REVEAL_DARK;
    var time = 0, settle = reduce ? 1 : 0, reveal = reduce ? revealTarget : 0;
    var frameNo = 0, frameT = 0, last = 0, raf = 0, lost = false;
    var dirA = 55 * Math.PI / 180, dirX = Math.sin(dirA), dirY = Math.cos(dirA);
    var MAX_STIR = 24, MAX_TWIRL = 4, STIR_LIFE = 1.7, STIR_GROW = 0.07, TWIRL_LIFE = 2.8, SETTLE_T = 1.4;
    var stirs = [], twirls = [];
    var stirData = new Float32Array(96), stirW = new Float32Array(24), twirlData = new Float32Array(16), occl = new Float32Array(4);
    var ptr = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, inside: false, fresh: true };
    var twirlDir = 1, lastTwirlDir = 1;

    function resize() {
      W = Math.max(1, canvas.clientWidth || window.innerWidth);
      H = Math.max(1, canvas.clientHeight || window.innerHeight);
      var mobile = W < 768;
      dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.25);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      if (!gl || gl.isContextLost() || !ftex || !fbo) return;
      var div = mobile ? 4 : 3;
      var w = Math.max(1, Math.round(canvas.width / div)), h = Math.max(1, Math.round(canvas.height / div));
      if (w !== fw || h !== fh) {
        fw = w; fh = h;
        gl.bindTexture(gl.TEXTURE_2D, ftex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ftex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      draw();
    }

    function draw() {
      if (lost || !gl || gl.isContextLost() || !fieldP || !compP || !vao || !ftex || !fbo || fw < 1 || fh < 1) return;
      var aspect = W / H;
      gl.bindVertexArray(vao);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, fw, fh);
      gl.useProgram(fieldP.program);
      gl.uniform1f(fieldP.u.uAspect, aspect);
      gl.uniform1f(fieldP.u.uTime, time);
      gl.uniform3fv(fieldP.u.uRamp, rampCur);
      gl.uniform2f(fieldP.u.uDir, dirX, dirY);
      gl.uniform1f(fieldP.u.uExtent, aspect * Math.abs(dirX) + Math.abs(dirY));
      gl.uniform4fv(fieldP.u.uStir, stirData);
      gl.uniform1fv(fieldP.u.uStirWeight, stirW);
      gl.uniform1i(fieldP.u.uStirCount, Math.min(stirs.length, MAX_STIR));
      gl.uniform1i(fieldP.u.uTwirlCount, Math.min(twirls.length, MAX_TWIRL));
      gl.uniform4fv(fieldP.u.uTwirl, twirlData);
      gl.uniform4fv(fieldP.u.uOcclude, occl);
      gl.uniform1f(fieldP.u.uSettle, settle * settle * (3 - 2 * settle));
      gl.uniform1f(fieldP.u.uReveal, reveal);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(compP.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, ftex);
      gl.uniform1i(compP.u.uField, 0);
      gl.uniform1f(compP.u.uGrainSize, W < 768 ? 1 : 0.85 * dpr);
      gl.uniform1f(compP.u.uFrame, frameNo);
      gl.uniform4fv(compP.u.uOcclude, occl);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function step(now) {
      var dt = last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 1 / 60;
      last = now;
      if (!reduce) time += dt * 0.2;
      if (settle < 1) settle = Math.min(1, settle + dt / SETTLE_T);
      if (!reduce && reveal < revealTarget) reveal = Math.min(revealTarget, reveal + dt * (revealTarget / 1.6));
      if (!reduce && reveal > revealTarget) reveal = Math.max(revealTarget, reveal - dt * 0.9);
      if (!reduce) {
        frameT += dt;
        if (frameT > 1 / 24) { frameT = 0; frameNo = (frameNo + 1) % 97; }
      }
      var aspect = W / H;
      var k = 1 - Math.exp(-dt / 0.06);
      var ux = ptr.sx, uy = ptr.sy;
      ptr.sx += (ptr.x - ptr.sx) * k;
      ptr.sy += (ptr.y - ptr.sy) * k;
      var vx = (ptr.sx - ux) / dt * aspect, vy = (ptr.sy - uy) / dt;
      ptr.vx = vx;

      var i, st;
      for (i = 0; i < stirs.length; i++) if (stirs[i].done) stirs[i].age += dt;
      if (!reduce && ptr.inside && Math.hypot(vx, vy) > 0.02) {
        var top = stirs[0];
        if (!top || top.done) {
          stirs.unshift({ x: 0, y: 0, vx: 0, vy: 0, age: 0, grow: 0, done: false });
          if (stirs.length > MAX_STIR) stirs.pop();
        }
        top = stirs[0];
        if (top) {
          top.x = (ptr.sx - 0.5) * aspect; top.y = ptr.sy - 0.5;
          top.vx = vx; top.vy = vy;
          top.grow = Math.min(1, top.grow + dt / STIR_GROW);
          top.done = top.grow >= 1;
        }
      } else if (stirs[0]) {
        stirs[0].done = true;
      }
      while (stirs.length) {
        st = stirs[stirs.length - 1];
        if (st && st.age > STIR_LIFE) stirs.pop(); else break;
      }
      for (i = 0; i < MAX_STIR; i++) {
        st = stirs[i];
        if (!st) { stirW[i] = 0; continue; }
        var n = 1 - st.age / STIR_LIFE;
        var r = Math.min(1, 2.2 / Math.max(Math.hypot(st.vx, st.vy), 0.001));
        stirData[i * 4] = st.x; stirData[i * 4 + 1] = st.y;
        stirData[i * 4 + 2] = st.vx * r; stirData[i * 4 + 3] = st.vy * r;
        stirW[i] = n * n * st.grow * 0.12;
      }

      for (i = 0; i < twirls.length; i++) twirls[i].age += dt;
      while (twirls.length) {
        st = twirls[twirls.length - 1];
        if (st && st.age > TWIRL_LIFE) twirls.pop(); else break;
      }
      twirlData.fill(0);
      for (i = 0; i < Math.min(twirls.length, MAX_TWIRL); i++) {
        st = twirls[i];
        var tn = st.age / TWIRL_LIFE;
        var env = Math.min(1, st.age / 0.14) * (1 - tn) * (1 - tn);
        twirlData[i * 4] = st.x; twirlData[i * 4 + 1] = st.y;
        twirlData[i * 4 + 2] = st.dir * 5.6 * env;
        twirlData[i * 4 + 3] = 0.28 + 0.28 * Math.min(1, st.age / 0.7);
      }

      if (rampMix < 1) {
        rampMix = Math.min(1, rampMix + dt / 0.55);
        var e = rampMix * rampMix * (3 - 2 * rampMix);
        for (i = 0; i < 15; i++) rampCur[i] = rampFrom[i] + (rampTo[i] - rampFrom[i]) * e;
      }
      draw();
    }

    function tick(now) {
      raf = 0;
      if (document.hidden || reduce) { last = 0; return; }
      step(now);
      raf = requestAnimationFrame(tick);
    }
    function wake() {
      if (document.hidden) return;
      if (reduce) { last = 0; step(performance.now()); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    }

    /* theme switches (site.js sets data-theme on <html>) */
    function setLight(light) {
      var target = light ? rampLight : rampDark;
      rampFrom.set(rampCur);
      rampTo.set(target);
      rampMix = 0;
      revealTarget = light ? REVEAL_LIGHT : REVEAL_DARK;
      if (reduce) { rampCur.set(target); rampMix = 1; reveal = revealTarget; step(performance.now()); }
    }
    new MutationObserver(function () {
      var light = root.getAttribute('data-theme') === 'light';
      if (light !== isLight) { isLight = light; setLight(light); }
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    /* pointer stir + click twirl */
    function onMove(e) {
      if (e.pointerType === 'touch') return;
      var t = e.clientX / W, n = 1 - e.clientY / H;
      ptr.inside = t >= 0 && t <= 1 && n >= 0 && n <= 1;
      ptr.x = t; ptr.y = n;
      if (ptr.fresh || !ptr.inside) { ptr.sx = t; ptr.sy = n; ptr.fresh = false; }
    }
    window.addEventListener('pointermove', function (e) {
      onMove(e);
      if (!raf && !reduce && !document.hidden && (ptr.inside || stirs.length)) raf = requestAnimationFrame(tick);
    }, { passive: true });
    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse') return;
      onMove(e);
      if (reduce || !ptr.inside) return;
      var d = Math.abs(ptr.vx) > 0.08 ? (ptr.vx < 0 ? 1 : -1) : lastTwirlDir;
      lastTwirlDir = twirlDir; twirlDir = d === 1 ? -1 : 1;
      twirls.unshift({ x: (ptr.x - 0.5) * (W / H), y: ptr.y - 0.5, age: 0, dir: d });
      if (twirls.length > MAX_TWIRL) twirls.pop();
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', function () { ptr.inside = false; });
    window.addEventListener('blur', function () { ptr.inside = false; });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { last = 0; wake(); } else { last = 0; } });

    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault(); lost = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0; last = 0;
    });
    canvas.addEventListener('webglcontextrestored', function () {
      lost = false; fw = 0; fh = 0;
      if (build()) { resize(); wake(); }
    });

    window.addEventListener('resize', function () { resize(); wake(); }, { passive: true });
    resize();
    wake();
  })();

  /* =====================================================================
     2. MASCOT — bigger eyes that clearly follow the pointer
     ===================================================================== */
  (function eyes() {
    var mini = document.querySelector('.hero-mini');
    var art = mini && mini.querySelector('.hero-mini__art');
    if (!art) return;
    var eyes = Array.prototype.slice.call(mini.querySelectorAll('.zm-eye'));
    if (!eyes.length) return;
    eyes.forEach(function (eye) {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      s.setAttribute('cx', eye.getAttribute('cx'));
      s.setAttribute('cy', eye.getAttribute('cy'));
      s.setAttribute('r', '5');
      s.setAttribute('class', 'v8-sclera');
      eye.parentNode.insertBefore(s, eye);
    });
    var px = 0, py = 0, raf = 0;
    function apply() {
      raf = 0;
      var r = art.getBoundingClientRect();
      if (!r.width) return;
      var cx = r.left + r.width * 0.5;
      var cy = r.top + r.height * 0.254;
      var dx = px - cx, dy = py - cy;
      var dist = Math.hypot(dx, dy) || 1;
      var reach = Math.min(1, dist / 120);
      var tx = (dx / dist) * 2.4 * reach;
      var ty = (dy / dist) * 1.8 * reach;
      var tr = 'translate(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px)';
      for (var i = 0; i < eyes.length; i++) eyes[i].style.setProperty('transform', tr, 'important');
    }
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      px = e.clientX; py = e.clientY;
      if (!raf) raf = requestAnimationFrame(apply);
    }, { passive: true });
    window.addEventListener('resize', function () { if (!raf) raf = requestAnimationFrame(apply); }, { passive: true });
  })();

  /* =====================================================================
     3. BIO LANGUAGES — samouly.dev-style 3D logo that springs out of the word
        v8 strings extend the site dictionaries (bio names the real stack in
        all 4 languages) and tech words are wrapped on every language switch
     ===================================================================== */
  var V8_I18N = {
    en: {
      'meta.title': 'Assahi - Software Engineer',
      'meta.desc': 'I’m Ziad, a software engineer in Cairo. I build AI and full-stack systems: ALIGN, a live AI audit agent, and Dental Palace, an offline clinic system a real dental clinic uses every day. Open to remote and freelance work.',
      'meta.ogTitle': 'Assahi - Software Engineer',
      'v8.avail': 'Available now · I reply within 24 hours',
      'v8.lcFallback': 'Solved counts are not showing for this profile right now.',
      'v8.idxAria': 'About sections',
      'v8.idxTop': 'Overview',
      'v8.idxTools': 'Tools',
      'v8.idxHelp': 'How I can help',
      'meta.ogDesc': 'Software engineer in Cairo. I’ve built a live AI audit agent and a clinic system a dental clinic uses every day. Open to remote roles and freelance work.',
      'hero.bio': 'I’m Ziad, a software engineer in Cairo. I build AI and full-stack systems that people actually use. Over the last <strong>1.5+ years</strong> I’ve shipped <a class="hero-tag hero-tag--blue" href="#align">ALIGN</a>, an AI audit agent made with Python and Streamlit that won’t state a rule unless it can quote the source, and <a class="hero-tag hero-tag--rose" href="#dental-palace">Dental Palace</a>, an offline clinic system a real dental clinic runs on every day, written in Node.js, SQLite and pure JavaScript with Arabic RTL support. I’d rather build something that works than something that only looks good in a demo.',
      'hero.toolsValue': 'Next.js, NestJS, Node.js, Python, Angular &amp; React',
      'v8.toolsTail': '. I use AI every day, but I still read and test what it gives me.',
      'v8.projects': 'Projects',
      'v8.viewAll': 'view all',
      'v8.flyAlign': 'AI audit agent · Python, Streamlit',
      'v8.flyDp': 'Offline clinic system · Node.js, SQLite',
      'v8.flyAnyfix': 'House-call repair page · soon',
      'v8.cv': 'Download CV',
      'v8.quickLinks': 'Quick links',
      'work.title': 'Things I’ve built,<br><em>and how they work.</em>',
      'work.lead': 'ALIGN is a live AI audit agent, and Dental Palace is an offline clinic system used every day in a real dental clinic. Two very different problems. The one rule I follow in both: I don’t ship something until I can show you why it’s right.',
      'align.sub': 'An AI audit agent for business policies: it won’t trust a rule unless it can quote the line it came from.',
      'align.desc': 'You give it policy documents and real order data. It pulls out the rules it can check, spots the ones that contradict each other, connects them to the orders they affect, and drafts fixes. A person then approves or rejects each fix.',
      'align.p1': '<strong>Every rule comes with its source.</strong> It reads .txt, .md and .pdf policies. If a rule can’t be tied to an exact quote, it’s dropped. Nothing gets guessed.',
      'align.p2': '<strong>Conflicts get flagged.</strong> When two documents disagree, it says so, links the rule to order records with pandas, and proposes a fix that only goes through once a human approves it.',
      'align.p3': '<strong>It still works offline.</strong> If there’s no API key or the Claude call fails, a deterministic rules engine takes over. Tested with pytest and deployed on Render.',
      'align.cap': 'real output from a demo company, using the offline rules engine',
      'align.liveCap': 'the live app, on a demo company, using the offline rules engine',
      'dp.sub': 'An offline clinic system with an Arabic interface, used every day in a real dental clinic.',
      'dp.desc': 'Patients, invoices, payments, a tooth chart, reports and backups, all on the clinic’s own network. Everything stays in Arabic RTL, nothing leaves the LAN, and there are no npm packages to keep an eye on.',
      'dp.p1': '<strong>It runs all day.</strong> Node.js with zero dependencies, SQLite and pure JavaScript on the clinic’s LAN. Backups and reports are built in.',
      'dp.p2': '<strong>Three seats, three levels of access.</strong> Reception can do everything, the doctor’s room can write but not everything, and the viewer is read-only. All of it is enforced on the server, with scrypt-hashed accounts.',
      'dp.p3': '<strong>The migration was checked.</strong> Every patient file, invoice and payment came over from the old DIMS system. We compared the totals and the database hash before handing it over.',
      'dp.note': 'Private repository. I can share it on request.',
      'dp.walkthrough': 'Ask me for a walkthrough',
      'exp.title': 'Experience and <em>training.</em>',
      'exp.lead': 'My training, client work and the year I spent editing video, with dates and what I actually did in each one.',
      'exp.e1.p': 'Building and testing REST APIs, TypeScript and Angular one request at a time. So far I’ve written 41 Postman requests.',
      'exp.e2.p': 'I had three or more regular clients, editing short-form and long-form videos from the first cut to final delivery.',
      'exp.e3.p': 'I built client websites from start to finish: WordPress, Shopify and Salla stores, plus setting up payment gateways.',
      'exp.e4.p': 'I handled day-to-day accounts and records: Excel reports, pivot tables and lookup functions.',
      'exp.e5.p': 'I study systems, security and software alongside the projects and training above. My current grade is Very Good.',
      'certs.lead': 'The courses I’ve finished, with the dates and details you can check.',
      'cert.1.desc': 'A 35-hour program (16 Nov – 3 Dec 2025) covering Python basics, AI for everyone, how generative AI works, building LLM apps with prompt engineering, and adding RAG to LLMs.',
      'cert.2.desc': 'An intro to generative AI and practical prompt design, with a credential you can verify online.',
      'cert.3.desc': 'NVIDIA Certificate of Competency, issued on 24 Nov 2025, for building LLM applications with prompt engineering.',
      'cert.4.desc': 'Certificate of Achievement for an 8-week programme in Virtual Assistance Skills in the Digital Age, issued on 26 Nov 2024.',
      'vid.title': 'Small films,<br><em>picked at random.</em>',
      'vid.lead': 'Vlogs, personal reflections and event films that I shot, edited and posted on my own channel. Every visit shows four of them, picked at random.',
      'vid.meta': '4 of more than 60 videos, picked at random from @ZiadAs-Sahi',
      'about.lead': 'I’m Ziad, a software engineer with <strong>1.5+ years</strong> of experience. I’m studying Computer and Information Systems Security at New Cairo Higher Institute and graduate in April 2027. Right now I’m also training in the MEAN stack at NTI.',
      'about.p2': 'Most of my work is in Next.js, NestJS, Node.js, Express, Angular and React, along with TypeScript, MongoDB, REST APIs and Docker. Before that I built client websites at Bidaya Agency and worked with accounts and data at Curves Medical.',
      'about.p3': 'What matters most to me is that things work after they leave my hands. A rule needs a real source behind it, a migration has to check out against its hash, and a laptop should start faster when I’m done with it than when I got it.',
      'about.langs': 'Arabic (native) <span aria-hidden="true">·</span> English (B2) <span aria-hidden="true">·</span> Cairo, GMT+2 <span aria-hidden="true">·</span> open to remote work',
      'about.now1.v': 'ALIGN, live on Render',
      'about.now2.v': 'NTI, MEAN Stack, Oct 2026 → now',
      'tools.note': 'The tools I reach for most, sorted by where they fit in a project.',
      'help.lead': 'Here are the three ways people usually get in touch. Pick whatever fits you best, or just skip to saying hi.',
      'help.1.p': 'Software or AI roles, remote or freelance. I’ll walk you through live demos, tests and docs I wrote myself.',
      'help.2.p': 'Still in progress. More soon.',
      'help.3.p': 'Vlogs, reflections and event films. More than 60 episodes on YouTube, in Arabic.',
      'contact.lead': 'I’m a software engineer. I can take your idea from the first sketch to something shipped and running, and I’d be happy to hear what you have in mind.',
      'note.msgPh': 'Tell me about it in your own words. I’ll answer the same way.',
      'note.subjectPh': 'A role, a project, a laptop…',
      'wm.hint': 'Hover a project to see a preview. Click to open the full case.',
      'wm.alignDesc': 'AI audit agent, live now',
      'wm.dpDesc': 'Offline clinic system, running in a real clinic',
      'lc.title': 'Algorithms I keep practicing.',
      'gh.title': 'My year on GitHub, square by square.'
    },
    ar: {
      'meta.title': 'Assahi - Software Engineer',
      'meta.desc': 'أنا زياد، مهندس برمجيات في القاهرة. أبني أنظمة ذكاء اصطناعي وويب متكامل: ALIGN، وكيل تدقيق بالذكاء الاصطناعي شغال لايف، وDental Palace، نظام عيادة من غير إنترنت بتستخدمه عيادة أسنان حقيقية كل يوم. متاح للعمل عن بُعد وللعمل الحر.',
      'meta.ogTitle': 'Assahi - Software Engineer',
      'v8.avail': 'متاح حاليًا · أردّ خلال 24 ساعة',
      'v8.lcFallback': 'أعداد الحلول مش ظاهرة للبروفايل ده حاليًا.',
      'v8.idxAria': 'أقسام عنّي',
      'v8.idxTop': 'نظرة عامة',
      'v8.idxTools': 'الأدوات',
      'v8.idxHelp': 'أقدر أساعد إزاي',
      'meta.ogDesc': 'مهندس برمجيات في القاهرة. عملت وكيل تدقيق بالذكاء الاصطناعي شغال لايف، ونظام عيادة بتستخدمه عيادة أسنان حقيقية كل يوم. متاح لوظائف عن بُعد وشغل حر.',
      'hero.bio': 'أنا زياد، مهندس برمجيات في القاهرة. أبني أنظمة ذكاء اصطناعي وتطبيقات ويب متكاملة الناس بتستخدمها فعلًا. خلال <strong>1.5+ سنة</strong> عملت <a class="hero-tag hero-tag--blue" href="#align">ALIGN</a>، وكيل تدقيق بالذكاء الاصطناعي مبني بـ Python وStreamlit، مش بيقول قاعدة إلا لو معاه مصدرها، و<a class="hero-tag hero-tag--rose" href="#dental-palace">Dental Palace</a>، نظام عيادة من غير إنترنت عيادة أسنان حقيقية بتشتغل عليه كل يوم، مكتوب بـ Node.js وSQLite وJavaScript خالص بدعم عربي RTL. أنا بفضّل أبني حاجة تشتغل بجد عن حاجة شكلها حلو في العرض وبس.',
      'hero.toolsValue': 'Next.js، NestJS، Node.js، Python، Angular وReact',
      'v8.toolsTail': '. بستخدم الذكاء الاصطناعي كل يوم، بس بفضل أراجع وأختبر اللي بيطلعه.',
      'v8.projects': 'المشاريع',
      'v8.viewAll': 'عرض الكل',
      'v8.flyAlign': 'وكيل تدقيق بالذكاء الاصطناعي · Python وStreamlit',
      'v8.flyDp': 'نظام عيادة أوفلاين · Node.js وSQLite',
      'v8.flyAnyfix': 'صفحة تصليح بالمنزل · قريبًا',
      'v8.cv': 'تحميل الـ CV',
      'v8.quickLinks': 'روابط سريعة',
      'work.title': 'اللي بنيته،<br><em>وإزاي بيشتغل.</em>',
      'work.lead': 'ALIGN وكيل تدقيق بالذكاء الاصطناعي شغال لايف، وDental Palace نظام عيادة من غير إنترنت بتستخدمه عيادة أسنان حقيقية كل يوم. مشكلتين مختلفتين تمامًا، والقاعدة اللي بمشي عليها في الاتنين واحدة: مش بسلّم حاجة قبل ما أقدر أوريك ليه هي صح.',
      'align.sub': 'وكيل تدقيق بالذكاء الاصطناعي لسياسات الشركات: مش بيثق في أي قاعدة إلا لو يقدر يقتبس السطر اللي جت منه.',
      'align.desc': 'بتديه مستندات السياسات وبيانات طلبات حقيقية. بيطلع القواعد اللي ينفع يفحصها، ويلاحظ اللي بيتعارض منها، ويربطها بالطلبات المتأثرة، ويكتب إصلاحات مقترحة. وفي الآخر إنسان هو اللي يوافق على كل إصلاح أو يرفضه.',
      'align.p1': '<strong>كل قاعدة معاها مصدرها.</strong> بيقرأ سياسات .txt و.md و.pdf. أي قاعدة مش مربوطة باقتباس حرفي من النص بتترفض. مفيش تخمين.',
      'align.p2': '<strong>التعارضات بتظهر.</strong> لو مستندين مختلفين، بيقولك على طول، ويربط القاعدة بسجلات الطلبات باستخدام pandas، ويقترح إصلاح مش بيتطبق غير لما إنسان يوافق عليه.',
      'align.p3': '<strong>وبيشتغل من غير إنترنت كمان.</strong> لو مفيش مفتاح API أو استدعاء Claude فشل، محرك قواعد حتمي بياخد مكانه. متغطي باختبارات pytest ومنشور على Render.',
      'align.cap': 'مخرج حقيقي لشركة تجريبية، بمحرك القواعد اللي بيشتغل من غير إنترنت',
      'align.liveCap': 'التطبيق المباشر، على شركة تجريبية، بمحرك القواعد اللي بيشتغل من غير إنترنت',
      'dp.sub': 'نظام عيادة من غير إنترنت وواجهته عربية، شغال كل يوم في عيادة أسنان حقيقية.',
      'dp.desc': 'المرضى والفواتير والمدفوعات وخريطة الأسنان والتقارير والنسخ الاحتياطي، كلها على شبكة العيادة نفسها. كله بالعربي RTL، ومفيش حاجة بتخرج برّه الشبكة، ومفيش حزم npm محتاجة متابعة.',
      'dp.p1': '<strong>شغال طول اليوم.</strong> Node.js من غير أي اعتماديات خارجية، وSQLite وJavaScript خالص على شبكة العيادة. النسخ الاحتياطي والتقارير موجودين جوّه النظام.',
      'dp.p2': '<strong>تلات مقاعد وتلات صلاحيات.</strong> الاستقبال عنده صلاحية كاملة، وأوضة الدكتور تقدر تكتب بس، وشاشة المشاهدة للقراءة فقط. كل ده مفروض من السيرفر، والحسابات متخزنة بـ scrypt.',
      'dp.p3': '<strong>الترحيل اتظبط واتأكدنا منه.</strong> كل ملفات المرضى والفواتير والمدفوعات انتقلت من نظام DIMS القديم. قارنّا الإجماليات وبصمة قاعدة البيانات قبل التسليم.',
      'dp.note': 'المستودع خاص. أقدر أشاركه لو طلبته.',
      'dp.walkthrough': 'اطلب مني جولة على النظام',
      'exp.title': 'الخبرة <em>والتدريب.</em>',
      'exp.lead': 'التدريب وشغل العملاء والسنة اللي قضيتها في مونتاج الفيديو، بالتواريخ واللي عملته فعلًا في كل مرحلة.',
      'exp.e1.p': 'ببني وأختبر REST APIs وTypeScript وAngular طلب ورا طلب. كتبت 41 طلب Postman لحد دلوقتي.',
      'exp.e2.p': 'كان عندي تلات عملاء دائمين أو أكتر، بمونتج فيديوهات قصيرة وطويلة من أول نسخة لحد التسليم النهائي.',
      'exp.e3.p': 'عملت مواقع للعملاء من الأول للآخر: مواقع WordPress وShopify وسلة، وكمان إعداد بوابات الدفع.',
      'exp.e4.p': 'كنت مسؤول عن الحسابات والسجلات اليومية: تقارير Excel والجداول المحورية ودوال البحث.',
      'exp.e5.p': 'بدرس الأنظمة والأمن والبرمجيات جنب المشاريع والتدريب اللي فوق. تقديري الحالي جيد جدًا.',
      'certs.lead': 'الدورات اللي خلصتها، بالتواريخ والتفاصيل اللي تقدر تتأكد منها.',
      'cert.1.desc': 'برنامج 35 ساعة (16 نوفمبر – 3 ديسمبر 2025) بيغطي أساسيات Python، والذكاء الاصطناعي للجميع، وشرح الذكاء الاصطناعي التوليدي، وبناء تطبيقات LLM بهندسة الأوامر، وإضافة RAG لنماذج LLM.',
      'cert.2.desc': 'مقدمة في الذكاء الاصطناعي التوليدي وتصميم الأوامر بشكل عملي، مع شهادة تقدر تتأكد منها أونلاين.',
      'cert.3.desc': 'شهادة كفاءة من NVIDIA، صادرة في 24 نوفمبر 2025، في بناء تطبيقات LLM بهندسة الأوامر.',
      'cert.4.desc': 'شهادة إنجاز لإتمام برنامج 8 أسابيع في مهارات المساعدة الافتراضية في العصر الرقمي، صادرة في 26 نوفمبر 2024.',
      'vid.title': 'أفلام صغيرة،<br><em>مختارة عشوائيًا.</em>',
      'vid.lead': 'فلوجز وخواطر وأفلام فعاليات صوّرتها ومونتجتها ونشرتها على قناتي. كل زيارة بتطلعلك أربعة منها بشكل عشوائي.',
      'vid.meta': '4 من أكتر من 60 فيديو، مختارة عشوائيًا من <bdi dir="ltr">@ZiadAs-Sahi</bdi>',
      'about.lead': 'أنا زياد، مهندس برمجيات عندي <strong>1.5+ سنة</strong> خبرة. بدرس أمن الحاسبات ونظم المعلومات في معهد القاهرة الجديدة العالي وتخرجي في أبريل 2027. وبدرب حاليًا على MEAN Stack في NTI.',
      'about.p2': 'معظم شغلي بـ Next.js وNestJS وNode.js وExpress وAngular وReact، ومعاهم TypeScript وMongoDB وREST APIs وDocker. قبل كده عملت مواقع للعملاء في Bidaya Agency، واشتغلت على الحسابات والبيانات في Curves Medical.',
      'about.p3': 'أهم حاجة عندي إن الشغل يشتغل فعلًا بعد ما يسيب إيدي. القاعدة لازم يكون وراها مصدر حقيقي، والترحيل لازم يتطابق مع الـ hash بتاعه، واللابتوب لازم يفتح أسرع بعد ما أخلصه من قبل ما ييجي.',
      'about.langs': 'العربية (اللغة الأم) <span aria-hidden="true">·</span> الإنجليزية (B2) <span aria-hidden="true">·</span> القاهرة، GMT+2 <span aria-hidden="true">·</span> متاح للعمل عن بُعد',
      'about.now1.v': 'ALIGN، شغال لايف على Render',
      'about.now2.v': 'NTI، MEAN Stack، أكتوبر 2026 → الآن',
      'tools.note': 'الأدوات اللي بستخدمها فعلًا، مترتبة حسب مكانها في الشغل.',
      'help.lead': 'دي تلات طرق الناس عادةً بتوصلني بيها. اختار اللي يشبهك، أو عدّي على طول وسلّم.',
      'help.1.p': 'وظائف برمجيات أو ذكاء اصطناعي، عن بُعد أو عمل حر. هوريك عروض حية واختبارات ومستندات كتبتها بنفسي.',
      'help.2.p': 'لسه شغال عليه. قريبًا.',
      'help.3.p': 'فلوجز وخواطر وأفلام فعاليات. أكتر من 60 حلقة على يوتيوب، بالعربية.',
      'contact.lead': 'أنا مهندس برمجيات. أقدر آخد فكرتك من أول رسمة لحد ما تطلع شغالة فعلًا، ويسعدني أسمع إنت بتفكر في إيه.',
      'note.msgPh': 'احكيلي عنها بأسلوبك. وهرد عليك بنفس الطريقة.',
      'note.subjectPh': 'وظيفة، مشروع، لابتوب…',
      'wm.hint': 'مرّر على مشروع تشوف معاينة. اضغط تفتح الحالة كاملة.',
      'wm.alignDesc': 'وكيل تدقيق بالذكاء الاصطناعي، شغال لايف الآن',
      'wm.dpDesc': 'نظام عيادة من غير إنترنت، شغال في عيادة حقيقية',
      'lc.title': 'خوارزميات بفضل أتمرن عليها.',
      'gh.title': 'سنتي على GitHub، مربّع بمربّع.'
    },
    de: {
      'meta.title': 'Assahi - Software Engineer',
      'meta.desc': 'Ich bin Ziad, Softwareentwickler in Kairo. Ich baue KI- und Full-Stack-Systeme: ALIGN, ein Live-KI-Audit-Agent, und Dental Palace, ein Offline-Praxissystem, das eine echte Zahnarztpraxis täglich nutzt. Offen für Remote- und freiberufliche Arbeit.',
      'meta.ogTitle': 'Assahi - Software Engineer',
      'v8.avail': 'Jetzt verfügbar · Ich antworte innerhalb von 24 Stunden',
      'v8.lcFallback': 'Die Zahlen der gelösten Aufgaben werden für dieses Profil gerade nicht angezeigt.',
      'v8.idxAria': 'Abschnitte zu mir',
      'v8.idxTop': 'Überblick',
      'v8.idxTools': 'Tools',
      'v8.idxHelp': 'Wie ich helfen kann',
      'meta.ogDesc': 'Softwareentwickler in Kairo. Ich habe einen Live-KI-Audit-Agenten gebaut und ein Praxissystem, das eine Zahnarztpraxis täglich nutzt. Offen für Remote-Stellen und freiberufliche Projekte.',
      'hero.bio': 'Ich bin Ziad, Softwareentwickler in Kairo. Ich baue KI- und Full-Stack-Systeme, die im Alltag wirklich benutzt werden. In den letzten <strong>1,5+ Jahren</strong> habe ich <a class="hero-tag hero-tag--blue" href="#align">ALIGN</a> veröffentlicht, einen KI-Audit-Agenten mit Python und Streamlit, der keine Regel nennt, ohne die Quelle zitieren zu können, und <a class="hero-tag hero-tag--rose" href="#dental-palace">Dental Palace</a>, ein Offline-Praxissystem, mit dem eine echte Zahnarztpraxis jeden Tag arbeitet, geschrieben mit Node.js, SQLite und reinem JavaScript samt arabischem RTL. Lieber baue ich etwas, das funktioniert, als etwas, das nur in der Demo gut aussieht.',
      'hero.toolsValue': 'Next.js, NestJS, Node.js, Python, Angular &amp; React',
      'v8.toolsTail': '. Ich nutze KI täglich, lese aber alles nach und teste, was sie liefert.',
      'v8.projects': 'Projekte',
      'v8.viewAll': 'alle ansehen',
      'v8.flyAlign': 'KI-Audit-Agent · Python, Streamlit',
      'v8.flyDp': 'Offline-Praxissystem · Node.js, SQLite',
      'v8.flyAnyfix': 'Hausbesuch-Reparaturseite · bald',
      'v8.cv': 'CV laden',
      'v8.quickLinks': 'Schnellzugriff',
      'work.title': 'Was ich gebaut habe,<br><em>und wie es funktioniert.</em>',
      'work.lead': 'ALIGN ist ein Live-KI-Audit-Agent, und Dental Palace ist ein Offline-Praxissystem, mit dem eine echte Zahnarztpraxis jeden Tag arbeitet. Zwei ganz verschiedene Probleme. Die Regel, die für beide gilt: Ich gebe nichts raus, bevor ich zeigen kann, warum es stimmt.',
      'align.sub': 'Ein KI-Audit-Agent für Geschäftsrichtlinien: Er traut keiner Regel, solange er nicht die Zeile zitieren kann, aus der sie stammt.',
      'align.desc': 'Du gibst ihm Richtliniendokumente und echte Bestelldaten. Es zieht die Regeln heraus, die sich prüfen lassen, findet die, die sich widersprechen, verknüpft sie mit den betroffenen Bestellungen und entwirft Korrekturen. Ein Mensch genehmigt oder lehnt jede Korrektur am Ende ab.',
      'align.p1': '<strong>Jede Regel kommt mit ihrer Quelle.</strong> Liest .txt-, .md- und .pdf-Richtlinien. Lässt sich eine Regel nicht an ein wörtliches Zitat binden, fällt sie raus. Geraten wird nichts.',
      'align.p2': '<strong>Widersprüche werden markiert.</strong> Wenn zwei Dokumente sich uneinig sind, sagt er das, verknüpft die Regel mit pandas mit den Bestelldaten und schlägt eine Korrektur vor, die erst nach menschlicher Freigabe gilt.',
      'align.p3': '<strong>Es läuft auch offline.</strong> Ohne API-Schlüssel oder wenn der Claude-Aufruf scheitert, übernimmt eine deterministische Regel-Engine. Mit pytest getestet und auf Render deployed.',
      'align.cap': 'echte Ausgabe einer Demo-Firma, mit der Offline-Regel-Engine',
      'align.liveCap': 'die Live-App, mit einer Demo-Firma und der Offline-Regel-Engine',
      'dp.sub': 'Ein Offline-Praxissystem mit arabischer Oberfläche, das täglich in einer echten Zahnarztpraxis läuft.',
      'dp.desc': 'Patienten, Rechnungen, Zahlungen, Zahnchart, Berichte und Backups, alles im eigenen Netz der Praxis. Alles auf Arabisch (RTL), nichts verlässt das LAN, und es gibt keine npm-Pakete, um die man sich kümmern muss.',
      'dp.p1': '<strong>Läuft den ganzen Tag.</strong> Node.js ohne Abhängigkeiten, SQLite und reines JavaScript im Praxis-LAN. Backups und Berichte sind eingebaut.',
      'dp.p2': '<strong>Drei Plätze, drei Rechte.</strong> Der Empfang darf alles, das Arztzimmer darf schreiben, aber nicht alles, und der Viewer darf nur lesen. Durchgesetzt wird das auf dem Server, mit scrypt-gehashten Konten.',
      'dp.p3': '<strong>Die Migration wurde geprüft.</strong> Alle Patientenakten, Rechnungen und Zahlungen kamen aus dem alten DIMS-System. Vor der Übergabe haben wir die Summen und den Datenbank-Hash verglichen.',
      'dp.note': 'Privates Repository. Ich teile es auf Anfrage.',
      'dp.walkthrough': 'Frag mich nach einer Vorführung',
      'exp.title': 'Erfahrung und <em>Ausbildung.</em>',
      'exp.lead': 'Meine Ausbildung, Kundenarbeit und das Jahr, in dem ich Videos geschnitten habe, mit Daten und dem, was ich jeweils wirklich gemacht habe.',
      'exp.e1.p': 'Ich baue und teste REST-APIs, TypeScript und Angular Request für Request. Bisher habe ich 41 Postman-Requests geschrieben.',
      'exp.e2.p': 'Ich hatte drei oder mehr feste Kunden und habe Kurz- und Langvideos vom ersten Schnitt bis zur finalen Abgabe geschnitten.',
      'exp.e3.p': 'Ich habe Kundenwebseiten von Anfang bis Ende gebaut: WordPress-, Shopify- und Salla-Shops, dazu die Einrichtung von Zahlungs-Gateways.',
      'exp.e4.p': 'Ich habe die laufende Buchhaltung und Aktenführung gemacht: Excel-Berichte, Pivot-Tabellen und Suchfunktionen.',
      'exp.e5.p': 'Ich studiere Systeme, Sicherheit und Software neben den Projekten und der Ausbildung oben. Meine aktuelle Note ist Sehr gut.',
      'certs.lead': 'Die Kurse, die ich abgeschlossen habe, mit Daten und Angaben, die du nachprüfen kannst.',
      'cert.1.desc': 'Ein 35-Stunden-Programm (16. Nov. – 3. Dez. 2025) mit Python-Grundlagen, KI für alle, der Erklärung generativer KI, dem Bau von LLM-Apps mit Prompt Engineering und der Erweiterung von LLMs mit RAG.',
      'cert.2.desc': 'Eine Einführung in generative KI und praktisches Prompt-Design, mit einem Zertifikat, das du online prüfen kannst.',
      'cert.3.desc': 'NVIDIA Certificate of Competency, ausgestellt am 24. Nov. 2025, für den Bau von LLM-Anwendungen mit Prompt Engineering.',
      'cert.4.desc': 'Certificate of Achievement für ein 8-wöchiges Programm in Virtual Assistance Skills in the Digital Age, ausgestellt am 26. Nov. 2024.',
      'vid.title': 'Kleine Filme,<br><em>zufällig ausgewählt.</em>',
      'vid.lead': 'Vlogs, persönliche Gedanken und Eventfilme, die ich selbst gedreht, geschnitten und auf meinem eigenen Kanal veröffentlicht habe. Bei jedem Besuch werden vier davon zufällig angezeigt.',
      'vid.meta': '4 von über 60 Videos, zufällig ausgewählt von @ZiadAs-Sahi',
      'about.lead': 'Ich bin Ziad, Software Engineer mit <strong>1,5+ Jahren</strong> Erfahrung. Ich studiere Computer and Information Systems Security am New Cairo Higher Institute und schließe im April 2027 ab. Nebenbei mache ich eine MEAN-Stack-Ausbildung bei NTI.',
      'about.p2': 'Meistens arbeite ich mit Next.js, NestJS, Node.js, Express, Angular und React, dazu TypeScript, MongoDB, REST APIs und Docker. Davor habe ich bei Bidaya Agency Kundenwebseiten gebaut und bei Curves Medical mit Buchhaltung und Daten gearbeitet.',
      'about.p3': 'Am wichtigsten ist mir, dass die Dinge funktionieren, wenn sie meine Hände verlassen. Eine Regel braucht eine echte Quelle, eine Migration muss gegen ihren Hash geprüft werden, und ein Laptop sollte danach schneller starten als vorher.',
      'about.langs': 'Arabisch (Muttersprache) <span aria-hidden="true">·</span> Englisch (B2) <span aria-hidden="true">·</span> Kairo, GMT+2 <span aria-hidden="true">·</span> offen für Remote',
      'about.now1.v': 'ALIGN, live auf Render',
      'about.now2.v': 'NTI, MEAN Stack, Okt. 2026 → heute',
      'tools.note': 'Die Tools, zu denen ich am häufigsten greife, sortiert nach ihrem Platz im Projekt.',
      'help.lead': 'Das sind die drei Wege, über die Leute meistens zu mir kommen. Such dir aus, was zu dir passt, oder sag einfach direkt Hallo.',
      'help.1.p': 'Software- oder KI-Rollen, remote oder freiberuflich. Ich zeige dir Live-Demos, Tests und Dokumentationen, die ich selbst geschrieben habe.',
      'help.2.p': 'Noch in Arbeit. Mehr bald.',
      'help.3.p': 'Vlogs, Gedanken und Eventfilme. Über 60 Folgen auf YouTube, auf Arabisch.',
      'contact.lead': 'Ich bin Softwareentwickler. Ich bringe deine Idee vom ersten Entwurf bis zu etwas, das läuft und online ist, und ich freue mich, von deiner Idee zu hören.',
      'note.msgPh': 'Erzähl es mir in deinen eigenen Worten. Ich antworte genauso.',
      'note.subjectPh': 'Eine Rolle, ein Projekt, ein Laptop…',
      'wm.hint': 'Fahre über ein Projekt, um eine Vorschau zu sehen. Klicke, um den ganzen Case zu öffnen.',
      'wm.alignDesc': 'KI-Audit-Agent, live',
      'wm.dpDesc': 'Offline-Praxissystem, in einer echten Praxis im Einsatz',
      'lc.title': 'Algorithmen, die ich weiter übe.',
      'gh.title': 'Mein Jahr auf GitHub, Feld für Feld.'
    },
    es: {
      'meta.title': 'Assahi - Software Engineer',
      'meta.desc': 'Soy Ziad, ingeniero de software en El Cairo. Construyo sistemas de IA y full-stack: ALIGN, un agente de auditoría con IA en vivo, y Dental Palace, un sistema de clínica sin conexión que una clínica dental real usa cada día. Disponible para trabajo remoto y freelance.',
      'meta.ogTitle': 'Assahi - Software Engineer',
      'v8.avail': 'Disponible ahora · Respondo en menos de 24 horas',
      'v8.lcFallback': 'Los conteos de ejercicios resueltos no se muestran en este perfil ahora mismo.',
      'v8.idxAria': 'Secciones sobre mí',
      'v8.idxTop': 'Resumen',
      'v8.idxTools': 'Herramientas',
      'v8.idxHelp': 'Cómo puedo ayudar',
      'meta.ogDesc': 'Ingeniero de software en El Cairo. He construido un agente de auditoría con IA en vivo y un sistema de clínica que una clínica dental usa cada día. Disponible para puestos remotos y proyectos freelance.',
      'hero.bio': 'Soy Ziad, ingeniero de software en El Cairo. Construyo sistemas de IA y full-stack que la gente usa de verdad. En los últimos <strong>1,5+ años</strong> he lanzado <a class="hero-tag hero-tag--blue" href="#align">ALIGN</a>, un agente de auditoría con IA hecho con Python y Streamlit que no afirma una norma si no puede citar la fuente, y <a class="hero-tag hero-tag--rose" href="#dental-palace">Dental Palace</a>, un sistema de clínica sin conexión que una clínica dental real usa cada día, escrito con Node.js, SQLite y JavaScript puro con soporte RTL en árabe. Prefiero construir algo que funcione a algo que solo quede bien en una demo.',
      'hero.toolsValue': 'Next.js, NestJS, Node.js, Python, Angular y React',
      'v8.toolsTail': '. Uso IA a diario, pero leo y pruebo todo lo que me da.',
      'v8.projects': 'Proyectos',
      'v8.viewAll': 'ver todos',
      'v8.flyAlign': 'Agente de auditoría con IA · Python, Streamlit',
      'v8.flyDp': 'Sistema de clínica offline · Node.js, SQLite',
      'v8.flyAnyfix': 'Página de reparaciones a domicilio · pronto',
      'v8.cv': 'Descargar CV',
      'v8.quickLinks': 'Enlaces rápidos',
      'work.title': 'Lo que he construido,<br><em>y cómo funciona.</em>',
      'work.lead': 'ALIGN es un agente de auditoría con IA que funciona en vivo, y Dental Palace es un sistema de clínica sin conexión que una clínica dental real usa cada día. Dos problemas muy distintos. La regla que sigo en los dos: no entrego nada hasta poder demostrar por qué está bien.',
      'align.sub': 'Un agente de auditoría con IA para políticas de empresa: no se fía de una norma si no puede citar la línea de la que sale.',
      'align.desc': 'Le das documentos de políticas y datos reales de pedidos. Saca las normas que se pueden comprobar, detecta las que se contradicen entre sí, las relaciona con los pedidos afectados y redacta correcciones. Después una persona aprueba o rechaza cada una.',
      'align.p1': '<strong>Cada norma viene con su fuente.</strong> Lee políticas .txt, .md y .pdf. Si una norma no se puede atar a una cita exacta, se descarta. No se adivina nada.',
      'align.p2': '<strong>Los conflictos salen a la luz.</strong> Si dos documentos se contradicen, lo avisa, relaciona la norma con los registros de pedidos usando pandas y propone una corrección que solo se aplica cuando una persona la aprueba.',
      'align.p3': '<strong>También funciona sin conexión.</strong> Si no hay clave de API o falla la llamada a Claude, entra un motor de reglas determinista. Probado con pytest y desplegado en Render.',
      'align.cap': 'salida real de una empresa de demostración, con el motor de reglas sin conexión',
      'align.liveCap': 'la app en vivo, con una empresa de demostración y el motor de reglas sin conexión',
      'dp.sub': 'Un sistema de clínica sin conexión y con interfaz en árabe, que se usa cada día en una clínica dental real.',
      'dp.desc': 'Pacientes, facturas, pagos, odontograma, informes y copias de seguridad, todo en la red de la propia clínica. Todo en árabe RTL, nada sale de la LAN y no hay paquetes npm de los que estar pendiente.',
      'dp.p1': '<strong>Funciona todo el día.</strong> Node.js sin dependencias, SQLite y JavaScript puro en la LAN de la clínica. Las copias de seguridad y los informes vienen integrados.',
      'dp.p2': '<strong>Tres puestos, tres permisos.</strong> Recepción puede hacer todo, la sala del doctor puede escribir pero no todo y el visor solo puede leer. Todo se controla en el servidor, con cuentas protegidas con scrypt.',
      'dp.p3': '<strong>La migración se comprobó.</strong> Todos los expedientes, facturas y pagos pasaron del antiguo sistema DIMS. Antes de entregar comparamos los totales y el hash de la base de datos.',
      'dp.note': 'Repositorio privado. Lo comparto si me lo pides.',
      'dp.walkthrough': 'Pídeme una demostración',
      'exp.title': 'Experiencia y <em>formación.</em>',
      'exp.lead': 'Mi formación, el trabajo con clientes y el año que pasé editando vídeo, con fechas y lo que hice de verdad en cada etapa.',
      'exp.e1.p': 'Construyo y pruebo APIs REST, TypeScript y Angular petición a petición. De momento llevo 41 peticiones de Postman.',
      'exp.e2.p': 'Tenía tres o más clientes habituales y montaba vídeos cortos y largos desde el primer corte hasta la entrega final.',
      'exp.e3.p': 'Hice webs de clientes de principio a fin: tiendas en WordPress, Shopify y Salla, además de configurar pasarelas de pago.',
      'exp.e4.p': 'Llevaba las cuentas y los registros del día a día: informes de Excel, tablas dinámicas y funciones de búsqueda.',
      'exp.e5.p': 'Estudio sistemas, seguridad y software a la vez que los proyectos y la formación de arriba. Mi nota actual es Muy bueno.',
      'certs.lead': 'Los cursos que he terminado, con fechas y datos que puedes comprobar.',
      'cert.1.desc': 'Un programa de 35 horas (16 nov – 3 dic 2025) con fundamentos de Python, IA para todos, explicación de la IA generativa, creación de apps LLM con ingeniería de prompts y ampliación de LLMs con RAG.',
      'cert.2.desc': 'Una introducción a la IA generativa y al diseño práctico de prompts, con una credencial que puedes verificar en línea.',
      'cert.3.desc': 'Certificado de competencia de NVIDIA, emitido el 24 nov 2025, por construir aplicaciones LLM con ingeniería de prompts.',
      'cert.4.desc': 'Certificado de logro por completar un programa de 8 semanas en Habilidades de Asistencia Virtual en la Era Digital, emitido el 26 nov 2024.',
      'vid.title': 'Vídeos cortos,<br><em>elegidos al azar.</em>',
      'vid.lead': 'Vlogs, reflexiones personales y vídeos de eventos que grabé, monté y publiqué en mi propio canal. En cada visita se muestran cuatro elegidos al azar.',
      'vid.meta': '4 de más de 60 vídeos, elegidos al azar de @ZiadAs-Sahi',
      'about.lead': 'Soy Ziad, ingeniero de software con <strong>1,5+ años</strong> de experiencia. Estudio Seguridad de Computadores y Sistemas de Información en New Cairo Higher Institute y me gradúo en abril de 2027. Ahora también hago formación de MEAN Stack en NTI.',
      'about.p2': 'Casi todo mi trabajo es con Next.js, NestJS, Node.js, Express, Angular y React, además de TypeScript, MongoDB, REST APIs y Docker. Antes construí webs de clientes en Bidaya Agency y trabajé con cuentas y datos en Curves Medical.',
      'about.p3': 'Lo que más me importa es que las cosas funcionen cuando salen de mis manos. Una norma necesita una fuente real, una migración tiene que cuadrar con su hash y un portátil debería arrancar más rápido cuando termino que cuando llegó.',
      'about.langs': 'Árabe (nativo) <span aria-hidden="true">·</span> Inglés (B2) <span aria-hidden="true">·</span> El Cairo, GMT+2 <span aria-hidden="true">·</span> disponible en remoto',
      'about.now1.v': 'ALIGN, en vivo en Render',
      'about.now2.v': 'NTI, MEAN Stack, oct 2026 → hoy',
      'tools.note': 'Las herramientas que uso de verdad, ordenadas según su lugar en el proyecto.',
      'help.lead': 'Estas son las tres formas en las que la gente suele escribirme. Elige la que más te pegue o pasa directo a saludar.',
      'help.1.p': 'Puestos de software o IA, remotos o freelance. Te enseño demos en vivo, tests y documentación que escribí yo mismo.',
      'help.2.p': 'Sigue en marcha. Muy pronto.',
      'help.3.p': 'Vlogs, reflexiones y vídeos de eventos. Más de 60 episodios en YouTube, en árabe.',
      'contact.lead': 'Soy ingeniero de software. Puedo llevar tu idea del primer boceto a algo publicado y funcionando, y me encantará saber qué tienes en mente.',
      'note.msgPh': 'Cuéntamelo con tus palabras. Yo te responderé igual.',
      'note.subjectPh': 'Un puesto, un proyecto, un portátil…',
      'wm.hint': 'Pasa el cursor por un proyecto para verlo. Haz clic para abrir el caso completo.',
      'wm.alignDesc': 'Agente de auditoría con IA, en vivo',
      'wm.dpDesc': 'Sistema de clínica sin conexión, funcionando en una clínica real',
      'lc.title': 'Algoritmos que sigo practicando.',
      'gh.title': 'Mi año en GitHub, casilla a casilla.'
    }
  };
  /* Round-4 additions: Ask-me-anything UI + new Work hover bits (4 languages, B2) */
  var V8_ASK_I18N = {
    en: {
      'ask.barSub': 'Open Q&A. I answer on X, and every answer can be quoted as a post.',
      'ask.open': 'See Q&A',
      'v8.liveTag': 'Live',
      'v8.offlineTag': 'Offline',
      'v8.soonBig': 'Coming soon',
      'v8.soonSub': 'The house-call repair page is still in the workshop.',
            'ask.askLabel': 'Your question',
      'ask.fine': 'No account needed to ask. Without a backend configured, your question opens in X so I see it there.',
      'ask.ownerK': 'Only Ziad needs this',
'ask.kicker': 'Ask me anything',
      'ask.ph': 'Type your question…',
      'ask.send': 'Send question',
      'ask.eyebrow': 'Open Q&A · replies on X',
      'ask.title': 'Ask me anything.',
      'ask.lead': 'Drop a question here. I answer on X, and each answer can be quoted straight into a post.',
      'ask.empty': 'No questions yet. Be the first.',
      'ask.feedTitle': 'Questions & answers',
      'ask.close': 'Close Q&A',
      'ask.sending': 'Sending…',
      'ask.sent': 'Question sent. It will show up here once answered.',
      'ask.xOpened': 'Opened X compose in a new tab — send it from there and I’ll see it.',
      'ask.error': 'Couldn’t send that. Try again, or ask me on X.',
      'ask.askOnX': 'Ask on X',
      'ask.ownerSignIn': 'I’m Ziad — connect X',
      'ask.ownerHint': 'Connect X to answer questions and quote them as posts.',
      'ask.ownerOut': 'Disconnect',
      'ask.ownerPw': 'I’m Ziad — owner sign-in',
      'ask.ownerPwOn': 'Owner mode on',
      'ask.ownerPwPrompt': 'Owner password',
      'ask.connected': 'Connected as',
      'ask.answerPh': 'Write your answer…',
      'ask.quote': 'Quote on X',
      'ask.reply': 'Reply on X',
      'ask.posting': 'Posting…',
      'ask.posted': 'Posted on X',
      'ask.needTweet': 'This question has no tweet to quote yet.',
      'ask.question': 'Question',
      'ask.questionBy': 'asked by',
      'ask.pending': 'Waiting for an answer',
      'ask.sentX': 'Opened in X compose',
      'v8.pvAlignLive': 'live app',
      'v8.pvAlignResult': 'audit result',
      'v8.pvDpLight': 'clinic · light',
      'v8.pvDpDark': 'clinic · dark',
      'v8.soonTag': 'Soon'
    },
    ar: {
      'ask.barSub': 'أسئلة مفتوحة. برد على X، وكل رد ينفع يتحول لبوست مقتبس.',
      'ask.open': 'شوف الأسئلة',
      'v8.liveTag': 'مباشر',
      'v8.offlineTag': 'أوفلاين',
      'v8.soonBig': 'قريبًا',
      'v8.soonSub': 'صفحة التصليح بالمنزل لسه في الورشة.',
            'ask.askLabel': 'سؤالك',
      'ask.fine': 'مش محتاج حساب عشان تسأل. وطالما مفيش backend متظبط، سؤالك هيتفتح على X عشان أشوفه هناك.',
      'ask.ownerK': 'الجزء ده لزياد بس',
'ask.kicker': 'اسألني أي حاجة',
      'ask.ph': 'اكتب سؤالك…',
      'ask.send': 'ابعت السؤال',
      'ask.eyebrow': 'أسئلة مفتوحة · الردود على X',
      'ask.title': 'اسألني أي حاجة.',
      'ask.lead': 'اكتب سؤالك هنا. أنا برد على X، وكل رد ينفع يتحول لبوست مقتبس على طول.',
      'ask.empty': 'لسه مفيش أسئلة. خليك أول واحد.',
      'ask.feedTitle': 'أسئلة وأجوبة',
      'ask.close': 'اقفل الأسئلة',
      'ask.sending': 'بيتبعت…',
      'ask.sent': 'السؤال اتبعت. هيظهر هنا أول ما يترد عليه.',
      'ask.xOpened': 'فتحنا صفحة النشر على X في تاب جديد — ابعته من هناك وأنا هشوفه.',
      'ask.error': 'السؤال مابعتناش. جرب تاني، أو اسألني على X.',
      'ask.askOnX': 'اسأل على X',
      'ask.ownerSignIn': 'أنا زياد — اربط X',
      'ask.ownerHint': 'اربط X عشان ترد على الأسئلة وتقتبسها كبوستات.',
      'ask.ownerOut': 'افصل الحساب',
      'ask.ownerPw': 'أنا زياد — دخول المالك',
      'ask.ownerPwOn': 'وضع المالك مفعّل',
      'ask.ownerPwPrompt': 'كلمة سر المالك',
      'ask.connected': 'متصل بحساب',
      'ask.answerPh': 'اكتب ردك…',
      'ask.quote': 'اقتبس على X',
      'ask.reply': 'رد على X',
      'ask.posting': 'بيتنشر…',
      'ask.posted': 'اتنشر على X',
      'ask.needTweet': 'السؤال ده لسه مالوش تغريدة تتعمل لها اقتباس.',
      'ask.question': 'سؤال',
      'ask.questionBy': 'سأل',
      'ask.pending': 'مستني رد',
      'ask.sentX': 'اتفتح في صفحة النشر على X',
      'v8.pvAlignLive': 'التطبيق المباشر',
      'v8.pvAlignResult': 'نتيجة التدقيق',
      'v8.pvDpLight': 'العيادة · فاتح',
      'v8.pvDpDark': 'العيادة · غامق',
      'v8.soonTag': 'قريبًا'
    },
    de: {
      'ask.barSub': 'Offenes Q&A. Ich antworte auf X, und jede Antwort lässt sich als Zitat-Post teilen.',
      'ask.open': 'Q&A ansehen',
      'v8.liveTag': 'Live',
      'v8.offlineTag': 'Offline',
      'v8.soonBig': 'Demnächst',
      'v8.soonSub': 'Die Hausbesuch-Reparaturseite ist noch in der Werkstatt.',
            'ask.askLabel': 'Deine Frage',
      'ask.fine': 'Zum Fragen brauchst du kein Konto. Ohne eingerichtetes Backend öffnet sich deine Frage in X, damit ich sie dort sehe.',
      'ask.ownerK': 'Das braucht nur Ziad',
'ask.kicker': 'Frag mich alles',
      'ask.ph': 'Schreib deine Frage…',
      'ask.send': 'Frage senden',
      'ask.eyebrow': 'Offenes Q&A · Antworten auf X',
      'ask.title': 'Frag mich alles.',
      'ask.lead': 'Stell deine Frage hier. Ich antworte auf X, und jede Antwort lässt sich direkt als Zitat-Post teilen.',
      'ask.empty': 'Noch keine Fragen. Sei die erste Person.',
      'ask.feedTitle': 'Fragen & Antworten',
      'ask.close': 'Q&A schließen',
      'ask.sending': 'Wird gesendet…',
      'ask.sent': 'Frage gesendet. Sie erscheint hier, sobald sie beantwortet ist.',
      'ask.xOpened': 'Der X-Composer wurde in einem neuen Tab geöffnet — schick sie dort ab, dann sehe ich sie.',
      'ask.error': 'Das hat nicht geklappt. Versuch es noch mal oder frag mich auf X.',
      'ask.askOnX': 'Auf X fragen',
      'ask.ownerSignIn': 'Ich bin Ziad — X verbinden',
      'ask.ownerHint': 'Verbinde X, um Fragen zu beantworten und als Posts zu zitieren.',
      'ask.ownerOut': 'Trennen',
      'ask.ownerPw': 'Ich bin Ziad — Admin-Anmeldung',
      'ask.ownerPwOn': 'Admin-Modus aktiv',
      'ask.ownerPwPrompt': 'Admin-Passwort',
      'ask.connected': 'Verbunden als',
      'ask.answerPh': 'Deine Antwort…',
      'ask.quote': 'Auf X zitieren',
      'ask.reply': 'Auf X antworten',
      'ask.posting': 'Wird gepostet…',
      'ask.posted': 'Auf X gepostet',
      'ask.needTweet': 'Zu dieser Frage gibt es noch keinen Tweet zum Zitieren.',
      'ask.question': 'Frage',
      'ask.questionBy': 'gefragt von',
      'ask.pending': 'Wartet auf Antwort',
      'ask.sentX': 'Im X-Composer geöffnet',
      'v8.pvAlignLive': 'Live-App',
      'v8.pvAlignResult': 'Audit-Ergebnis',
      'v8.pvDpLight': 'Praxis · hell',
      'v8.pvDpDark': 'Praxis · dunkel',
      'v8.soonTag': 'Bald'
    },
    es: {
      'ask.barSub': 'Q&A abierto. Respondo en X y cada respuesta se puede citar como publicación.',
      'ask.open': 'Ver Q&A',
      'v8.liveTag': 'En vivo',
      'v8.offlineTag': 'Offline',
      'v8.soonBig': 'Muy pronto',
      'v8.soonSub': 'La página de reparaciones a domicilio sigue en el taller.',
            'ask.askLabel': 'Tu pregunta',
      'ask.fine': 'No hace falta cuenta para preguntar. Sin un backend configurado, tu pregunta se abre en X para que la vea allí.',
      'ask.ownerK': 'Esto solo lo necesita Ziad',
'ask.kicker': 'Pregúntame lo que quieras',
      'ask.ph': 'Escribe tu pregunta…',
      'ask.send': 'Enviar pregunta',
      'ask.eyebrow': 'Q&A abierto · respuestas en X',
      'ask.title': 'Pregúntame lo que quieras.',
      'ask.lead': 'Deja aquí tu pregunta. Respondo en X y cada respuesta se puede citar directamente como publicación.',
      'ask.empty': 'Aún no hay preguntas. Sé la primera persona.',
      'ask.feedTitle': 'Preguntas y respuestas',
      'ask.close': 'Cerrar Q&A',
      'ask.sending': 'Enviando…',
      'ask.sent': 'Pregunta enviada. Aparecerá aquí cuando tenga respuesta.',
      'ask.xOpened': 'Abrimos el compositor de X en otra pestaña: envíala desde allí y la veré.',
      'ask.error': 'No se pudo enviar. Inténtalo otra vez o pregúntame en X.',
      'ask.askOnX': 'Preguntar en X',
      'ask.ownerSignIn': 'Soy Ziad — conectar X',
      'ask.ownerHint': 'Conecta X para responder preguntas y citarlas como publicaciones.',
      'ask.ownerOut': 'Desconectar',
      'ask.ownerPw': 'Soy Ziad — acceso de propietario',
      'ask.ownerPwOn': 'Modo propietario activado',
      'ask.ownerPwPrompt': 'Contraseña del propietario',
      'ask.connected': 'Conectado como',
      'ask.answerPh': 'Escribe tu respuesta…',
      'ask.quote': 'Citar en X',
      'ask.reply': 'Responder en X',
      'ask.posting': 'Publicando…',
      'ask.posted': 'Publicado en X',
      'ask.needTweet': 'Esta pregunta aún no tiene un tuit que se pueda citar.',
      'ask.question': 'Pregunta',
      'ask.questionBy': 'preguntó',
      'ask.pending': 'Esperando respuesta',
      'ask.sentX': 'Abierta en el compositor de X',
      'v8.pvAlignLive': 'app en vivo',
      'v8.pvAlignResult': 'resultado de auditoría',
      'v8.pvDpLight': 'clínica · claro',
      'v8.pvDpDark': 'clínica · oscuro',
      'v8.soonTag': 'Pronto'
    }
  };
  Object.keys(V8_ASK_I18N).forEach(function (l) {
    if (!V8_I18N[l]) V8_I18N[l] = {};
    Object.keys(V8_ASK_I18N[l]).forEach(function (k) { V8_I18N[l][k] = V8_ASK_I18N[l][k]; });
  });
  (function v8i18n() {
    var I = window.SITE_I18N;
    if (!I) return;
    var mine = {};
    Object.keys(V8_I18N).forEach(function (l) {
      if (!I[l]) return;
      Object.keys(V8_I18N[l]).forEach(function (k) { I[l][k] = V8_I18N[l][k]; mine[k] = 1; });
    });
    var lang = root.getAttribute('lang') || 'en';
    var d = I[lang] || I.en;
    /* site.js applied the original dictionaries before this file ran — repaint ours once */
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n]'), function (el) {
      var key = el.getAttribute('data-i18n');
      if (mine[key] && typeof d[key] === 'string') el.innerHTML = d[key];
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n-attr]'), function (el) {
      (el.getAttribute('data-i18n-attr') || '').split(';').forEach(function (pair) {
        var i = pair.indexOf(':');
        if (i < 1) return;
        var attr = pair.slice(0, i).trim(), key = pair.slice(i + 1).trim();
        if (mine[key] && typeof d[key] === 'string') el.setAttribute(attr, d[key]);
      });
    });
    /* meta tags: site.js read the old dictionary before we loaded — refresh them once */
    if (d['meta.title']) document.title = d['meta.title'];
    [['meta[name="description"]', 'meta.desc'], ['meta[property="og:title"]', 'meta.ogTitle'], ['meta[property="og:description"]', 'meta.ogDesc'], ['meta[property="og:image:alt"]', 'meta.ogTitle'], ['meta[name="twitter:title"]', 'meta.ogTitle'], ['meta[name="twitter:description"]', 'meta.ogDesc'], ['meta[name="twitter:image:alt"]', 'meta.ogTitle']].forEach(function (pair) {
      var m = document.querySelector(pair[0]);
      if (m && typeof d[pair[1]] === 'string') m.setAttribute('content', d[pair[1]]);
    });
  })();

  var TECH = {
    python:     { c: '#3776ab', ink: '#ffffff', n: 'Python',      rel: ['align'] },
    streamlit:  { c: '#ff4b4b', ink: '#ffffff', n: 'Streamlit',   rel: ['align'] },
    nodedotjs:  { c: '#3f8f3a', ink: '#ffffff', n: 'Node.js',     rel: ['dental-palace'] },
    sqlite:     { c: '#0f80cc', ink: '#ffffff', n: 'SQLite',      rel: ['dental-palace'] },
    javascript: { c: '#f7df1e', ink: '#1d1405', n: 'JavaScript',  rel: ['dental-palace'] },
    nextdotjs:  { c: '#17171c', ink: '#ffffff', n: 'Next.js' },
    nestjs:     { c: '#e0234e', ink: '#ffffff', n: 'NestJS' },
    angular:    { c: '#dd0031', ink: '#ffffff', n: 'Angular' },
    react:      { c: '#0b7fa8', ink: '#ffffff', n: 'React' }
  };
  var TECH_WORD = {
    'Python': 'python', 'Streamlit': 'streamlit', 'Node.js': 'nodedotjs', 'SQLite': 'sqlite',
    'JavaScript': 'javascript', 'Next.js': 'nextdotjs', 'NestJS': 'nestjs', 'Angular': 'angular', 'React': 'react'
  };
  var TECH_ANY = /Python|Streamlit|Node\.js|SQLite|JavaScript|Next\.js|NestJS|Angular|React/;
  var TECH_ALL = /Python|Streamlit|Node\.js|SQLite|JavaScript|Next\.js|NestJS|Angular|React/g;

  /* wrap every tech word in the bio + daily workflow with a plain-text .morph span */
  function wrapTech(host) {
    if (!host) return;
    var walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) {
      var tn = walker.currentNode;
      var p = tn.parentNode;
      if (!p || !TECH_ANY.test(tn.nodeValue)) continue;
      if (p.closest && p.closest('.morph, a, button, script, style')) continue;
      nodes.push(tn);
    }
    nodes.forEach(function (tn) {
      var text = tn.nodeValue, m, last = 0, frag = null;
      TECH_ALL.lastIndex = 0;
      while ((m = TECH_ALL.exec(text))) {
        var before = m.index > 0 ? text.charAt(m.index - 1) : '';
        var after = text.charAt(m.index + m[0].length);
        if (/[A-Za-z0-9_.]/.test(before) || /[A-Za-z0-9_.]/.test(after)) continue;
        if (!frag) frag = document.createDocumentFragment();
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var sp = document.createElement('span');
        sp.className = 'morph';
        sp.setAttribute('data-morph', TECH_WORD[m[0]]);
        sp.setAttribute('tabindex', '0');
        sp.textContent = m[0];
        frag.appendChild(sp);
        last = m.index + m[0].length;
      }
      if (!frag) return;
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      tn.parentNode.replaceChild(frag, tn);
    });
  }

  var closeMorphPop = (function morphPop() {
    var bioHost = document.querySelector('.hero-bio');
    var stackHost = document.querySelector('.hero-stack b');
    var aboutHost = document.querySelector('.about-copy');
    wrapTech(bioHost);
    wrapTech(stackHost);
    wrapTech(aboutHost);

    var LOGO_DATA = {"angular":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3EAngular%3C%2Ftitle%3E%3Cpath%20d%3D%22M16.712%2017.711H7.288l-1.204%202.916L12%2024l5.916-3.373-1.204-2.916ZM14.692%200l7.832%2016.855.814-12.856L14.692%200ZM9.308%200%20.662%203.999l.814%2012.856L9.308%200Zm-.405%2013.93h6.198L12%206.396%208.903%2013.93Z%22%2F%3E%3C%2Fsvg%3E","javascript":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3EJavaScript%3C%2Ftitle%3E%3Cpath%20d%3D%22M0%200h24v24H0V0zm22.034%2018.276c-.175-1.095-.888-2.015-3.003-2.873-.736-.345-1.554-.585-1.797-1.14-.091-.33-.105-.51-.046-.705.15-.646.915-.84%201.515-.66.39.12.75.42.976.9%201.034-.676%201.034-.676%201.755-1.125-.27-.42-.404-.601-.586-.78-.63-.705-1.469-1.065-2.834-1.034l-.705.089c-.676.165-1.32.525-1.71%201.005-1.14%201.291-.811%203.541.569%204.471%201.365%201.02%203.361%201.244%203.616%202.205.24%201.17-.87%201.545-1.966%201.41-.811-.18-1.26-.586-1.755-1.336l-1.83%201.051c.21.48.45.689.81%201.109%201.74%201.756%206.09%201.666%206.871-1.004.029-.09.24-.705.074-1.65l.046.067zm-8.983-7.245h-2.248c0%201.938-.009%203.864-.009%205.805%200%201.232.063%202.363-.138%202.711-.33.689-1.18.601-1.566.48-.396-.196-.597-.466-.83-.855-.063-.105-.11-.196-.127-.196l-1.825%201.125c.305.63.75%201.172%201.324%201.517.855.51%202.004.675%203.207.405.783-.226%201.458-.691%201.811-1.411.51-.93.402-2.07.397-3.346.012-2.054%200-4.109%200-6.179l.004-.056z%22%2F%3E%3C%2Fsvg%3E","nestjs":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3ENestJS%3C%2Ftitle%3E%3Cpath%20d%3D%22M14.131.047c-.173%200-.334.037-.483.087.316.21.49.49.576.806.007.043.019.074.025.117a.681.681%200%200%201%20.013.112c.024.545-.143.614-.26.936-.18.415-.13.861.086%201.22a.74.74%200%200%200%20.074.137c-.235-1.568%201.073-1.803%201.314-2.293.019-.428-.334-.713-.613-.911a1.37%201.37%200%200%200-.732-.21zM16.102.4c-.024.143-.006.106-.012.18-.006.05-.006.112-.012.161-.013.05-.025.1-.044.149-.012.05-.03.1-.05.149l-.067.142c-.02.025-.031.05-.05.075l-.037.055a2.152%202.152%200%200%201-.093.124c-.037.038-.068.081-.112.112v.006c-.037.031-.074.068-.118.1-.13.099-.278.173-.415.266-.043.03-.087.056-.124.093a.906.906%200%200%200-.118.099c-.043.037-.074.074-.111.118-.031.037-.068.08-.093.124a1.582%201.582%200%200%200-.087.13c-.025.05-.043.093-.068.142-.019.05-.037.093-.05.143a2.007%202.007%200%200%200-.043.155c-.006.025-.006.056-.012.08-.007.025-.007.05-.013.075%200%20.05-.006.105-.006.155%200%20.037%200%20.074.006.111%200%20.05.006.1.019.155.006.05.018.1.03.15.02.049.032.098.05.148.013.03.031.062.044.087l-1.426-.552c-.241-.068-.477-.13-.719-.186l-.39-.093c-.372-.074-.75-.13-1.128-.167-.013%200-.019-.006-.031-.006A11.082%2011.082%200%200%200%208.9%202.855c-.378.025-.756.074-1.134.136a12.45%2012.45%200%200%200-.837.174l-.279.074c-.092.037-.18.08-.266.118l-.205.093c-.012.006-.024.006-.03.012-.063.031-.118.056-.174.087a2.738%202.738%200%200%200-.236.118c-.043.018-.086.043-.124.062a.559.559%200%200%201-.055.03c-.056.032-.112.063-.162.094a1.56%201.56%200%200%200-.148.093c-.044.03-.087.055-.124.086-.006.007-.013.007-.019.013-.037.025-.08.056-.118.087l-.012.012-.093.074c-.012.007-.025.019-.037.025-.031.025-.062.056-.093.08-.006.013-.019.02-.025.025-.037.038-.074.069-.111.106-.007%200-.007.006-.013.012a1.742%201.742%200%200%200-.111.106c-.007.006-.007.012-.013.012a1.454%201.454%200%200%200-.093.1c-.012.012-.03.024-.043.036a1.374%201.374%200%200%201-.106.112c-.006.012-.018.019-.024.03-.05.05-.093.1-.143.15l-.018.018c-.1.106-.205.211-.317.304-.111.1-.229.192-.347.273a3.777%203.777%200%200%201-.762.421c-.13.056-.267.106-.403.149-.26.056-.527.161-.756.18-.05%200-.105.012-.155.018l-.155.037-.149.056c-.05.019-.099.044-.148.068-.044.031-.093.056-.137.087a1.011%201.011%200%200%200-.124.106c-.043.03-.087.074-.124.111-.037.043-.074.08-.105.124-.031.05-.068.093-.093.143a1.092%201.092%200%200%200-.087.142c-.025.056-.05.106-.068.161-.019.05-.037.106-.056.161-.012.05-.025.1-.03.15%200%20.005-.007.012-.007.018-.012.056-.012.13-.019.167C.006%207.95%200%207.986%200%208.03a.657.657%200%200%200%20.074.31v.006c.019.037.044.075.069.112.024.037.05.074.08.111.031.031.068.069.106.1a.906.906%200%200%200%20.117.099c.149.13.186.173.378.272.031.019.062.031.1.05.006%200%20.012.006.018.006%200%20.013%200%20.019.006.031a1.272%201.272%200%200%200%20.08.298c.02.037.032.074.05.111.007.013.013.025.02.031.024.05.049.093.073.137l.093.13c.031.037.069.08.106.118.037.037.074.068.118.105%200%200%20.006.006.012.006.037.031.074.062.112.087a.986.986%200%200%200%20.136.08c.043.025.093.05.142.069a.73.73%200%200%200%20.124.043c.007.006.013.006.025.012.025.007.056.013.08.019-.018.335-.024.65.026.762.055.124.328-.254.6-.688-.036.428-.061.93%200%201.079.069.155.44-.329.763-.862%204.395-1.016%208.405%202.02%208.826%206.31-.08-.67-.905-1.041-1.283-.948-.186.458-.502%201.047-1.01%201.413.043-.41.025-.83-.062-1.24a4.009%204.009%200%200%201-.769%201.562c-.588.043-1.177-.242-1.487-.67-.025-.018-.031-.055-.05-.08-.018-.043-.037-.087-.05-.13a.515.515%200%200%201-.037-.13c-.006-.044-.006-.087-.006-.137v-.093a.992.992%200%200%201%20.031-.13c.013-.043.025-.086.044-.13.024-.043.043-.087.074-.13.105-.298.105-.54-.087-.682a.706.706%200%200%200-.118-.062c-.024-.006-.055-.018-.08-.025l-.05-.018a.847.847%200%200%200-.13-.031.472.472%200%200%200-.13-.019%201.01%201.01%200%200%200-.136-.012c-.031%200-.062.006-.093.006a.484.484%200%200%200-.137.019c-.043.006-.086.012-.13.024a1.068%201.068%200%200%200-.13.044c-.043.018-.08.037-.124.056-.037.018-.074.043-.118.062-1.444.942-.582%203.148.403%203.787-.372.068-.75.148-.855.229l-.013.012c.267.161.546.298.837.416.397.13.818.247%201.004.297v.006a5.996%205.996%200%200%200%201.562.112c2.746-.192%204.996-2.281%205.405-5.033l.037.161c.019.112.043.23.056.347v.006c.012.056.018.112.025.162v.024c.006.056.012.112.012.162.006.068.012.136.012.204v.1c0%20.03.007.067.007.098%200%20.038-.007.075-.007.112v.087c0%20.043-.006.08-.006.124%200%20.025%200%20.05-.006.08%200%20.044-.006.087-.006.137-.006.018-.006.037-.006.055l-.02.143c0%20.019%200%20.037-.005.056-.007.062-.019.118-.025.18v.012l-.037.174v.018l-.037.167c0%20.007-.007.02-.007.025a1.663%201.663%200%200%201-.043.168v.018c-.019.062-.037.118-.05.174-.006.006-.006.012-.006.012l-.056.186c-.024.062-.043.118-.068.18-.025.062-.043.124-.068.18-.025.062-.05.117-.074.18h-.007c-.024.055-.05.117-.08.173a.302.302%200%200%201-.019.043c-.006.006-.006.013-.012.019a5.867%205.867%200%200%201-1.742%202.082c-.05.031-.099.069-.149.106-.012.012-.03.018-.043.03a2.603%202.603%200%200%201-.136.094l.018.037h.007l.26-.037h.006c.161-.025.322-.056.483-.087.044-.006.093-.019.137-.031l.087-.019c.043-.006.086-.018.13-.024.037-.013.074-.02.111-.031.62-.15%201.221-.354%201.798-.595a9.926%209.926%200%200%201-3.85%203.142c.714-.05%201.426-.167%202.114-.366a9.903%209.903%200%200%200%205.857-4.68%209.893%209.893%200%200%201-1.667%203.986%209.758%209.758%200%200%200%201.655-1.376%209.824%209.824%200%200%200%202.61-5.268c.21.98.272%201.99.18%202.987%204.474-6.241.371-12.712-1.346-14.416-.006-.013-.012-.019-.012-.031-.006.006-.006.006-.006.012%200-.006%200-.006-.007-.012%200%20.074-.006.148-.012.223a8.34%208.34%200%200%201-.062.415c-.03.136-.068.273-.105.41-.044.13-.093.266-.15.396a5.322%205.322%200%200%201-.185.378%204.735%204.735%200%200%201-.477.688c-.093.111-.192.21-.292.31a3.994%203.994%200%200%201-.18.155l-.142.124a3.459%203.459%200%200%201-.347.241%204.295%204.295%200%200%201-.366.211c-.13.062-.26.118-.39.174a4.364%204.364%200%200%201-.818.223c-.143.025-.285.037-.422.05a4.914%204.914%200%200%201-.297.012%204.66%204.66%200%200%201-.422-.025%203.137%203.137%200%200%201-.421-.062%203.136%203.136%200%200%201-.415-.105h-.007c.137-.013.273-.025.41-.05a4.493%204.493%200%200%200%20.818-.223c.136-.05.266-.112.39-.174.13-.062.248-.13.372-.204.118-.08.235-.161.347-.248.112-.087.217-.18.316-.279.105-.093.198-.198.291-.304.093-.111.18-.223.26-.334.013-.019.026-.044.038-.062.062-.1.124-.199.18-.298a4.272%204.272%200%200%200%20.334-.775c.044-.13.075-.266.106-.403.025-.142.05-.278.062-.415.012-.142.025-.285.025-.421%200-.1-.007-.199-.013-.298a6.726%206.726%200%200%200-.05-.415%204.493%204.493%200%200%200-.092-.415c-.044-.13-.087-.267-.137-.397-.05-.13-.111-.26-.173-.384-.069-.124-.137-.248-.211-.366a6.843%206.843%200%200%200-.248-.34c-.093-.106-.186-.212-.285-.317a3.878%203.878%200%200%200-.161-.155c-.28-.217-.57-.421-.862-.607a1.154%201.154%200%200%200-.124-.062%202.415%202.415%200%200%200-.589-.26Z%22%2F%3E%3C%2Fsvg%3E","nextdotjs":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3ENext.js%3C%2Ftitle%3E%3Cpath%20d%3D%22M18.665%2021.978C16.758%2023.255%2014.465%2024%2012%2024%205.377%2024%200%2018.623%200%2012S5.377%200%2012%200s12%205.377%2012%2012c0%203.583-1.574%206.801-4.067%209.001L9.219%207.2H7.2v9.596h1.615V9.251l9.85%2012.727Zm-3.332-8.533%201.6%202.061V7.2h-1.6v6.245Z%22%2F%3E%3C%2Fsvg%3E","nodedotjs":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3ENode.js%3C%2Ftitle%3E%3Cpath%20d%3D%22M11.998%2C24c-0.321%2C0-0.641-0.084-0.922-0.247l-2.936-1.737c-0.438-0.245-0.224-0.332-0.08-0.383%20c0.585-0.203%2C0.703-0.25%2C1.328-0.604c0.065-0.037%2C0.151-0.023%2C0.218%2C0.017l2.256%2C1.339c0.082%2C0.045%2C0.197%2C0.045%2C0.272%2C0l8.795-5.076%20c0.082-0.047%2C0.134-0.141%2C0.134-0.238V6.921c0-0.099-0.053-0.192-0.137-0.242l-8.791-5.072c-0.081-0.047-0.189-0.047-0.271%2C0%20L3.075%2C6.68C2.99%2C6.729%2C2.936%2C6.825%2C2.936%2C6.921v10.15c0%2C0.097%2C0.054%2C0.189%2C0.139%2C0.235l2.409%2C1.392%20c1.307%2C0.654%2C2.108-0.116%2C2.108-0.89V7.787c0-0.142%2C0.114-0.253%2C0.256-0.253h1.115c0.139%2C0%2C0.255%2C0.112%2C0.255%2C0.253v10.021%20c0%2C1.745-0.95%2C2.745-2.604%2C2.745c-0.508%2C0-0.909%2C0-2.026-0.551L2.28%2C18.675c-0.57-0.329-0.922-0.945-0.922-1.604V6.921%20c0-0.659%2C0.353-1.275%2C0.922-1.603l8.795-5.082c0.557-0.315%2C1.296-0.315%2C1.848%2C0l8.794%2C5.082c0.57%2C0.329%2C0.924%2C0.944%2C0.924%2C1.603%20v10.15c0%2C0.659-0.354%2C1.273-0.924%2C1.604l-8.794%2C5.078C12.643%2C23.916%2C12.324%2C24%2C11.998%2C24z%20M19.099%2C13.993%20c0-1.9-1.284-2.406-3.987-2.763c-2.731-0.361-3.009-0.548-3.009-1.187c0-0.528%2C0.235-1.233%2C2.258-1.233%20c1.807%2C0%2C2.473%2C0.389%2C2.747%2C1.607c0.024%2C0.115%2C0.129%2C0.199%2C0.247%2C0.199h1.141c0.071%2C0%2C0.138-0.031%2C0.186-0.081%20c0.048-0.054%2C0.074-0.123%2C0.067-0.196c-0.177-2.098-1.571-3.076-4.388-3.076c-2.508%2C0-4.004%2C1.058-4.004%2C2.833%20c0%2C1.925%2C1.488%2C2.457%2C3.895%2C2.695c2.88%2C0.282%2C3.103%2C0.703%2C3.103%2C1.269c0%2C0.983-0.789%2C1.402-2.642%2C1.402%20c-2.327%2C0-2.839-0.584-3.011-1.742c-0.02-0.124-0.126-0.215-0.253-0.215h-1.137c-0.141%2C0-0.254%2C0.112-0.254%2C0.253%20c0%2C1.482%2C0.806%2C3.248%2C4.655%2C3.248C17.501%2C17.007%2C19.099%2C15.91%2C19.099%2C13.993z%22%2F%3E%3C%2Fsvg%3E","python":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3EPython%3C%2Ftitle%3E%3Cpath%20d%3D%22M14.25.18l.9.2.73.26.59.3.45.32.34.34.25.34.16.33.1.3.04.26.02.2-.01.13V8.5l-.05.63-.13.55-.21.46-.26.38-.3.31-.33.25-.35.19-.35.14-.33.1-.3.07-.26.04-.21.02H8.77l-.69.05-.59.14-.5.22-.41.27-.33.32-.27.35-.2.36-.15.37-.1.35-.07.32-.04.27-.02.21v3.06H3.17l-.21-.03-.28-.07-.32-.12-.35-.18-.36-.26-.36-.36-.35-.46-.32-.59-.28-.73-.21-.88-.14-1.05-.05-1.23.06-1.22.16-1.04.24-.87.32-.71.36-.57.4-.44.42-.33.42-.24.4-.16.36-.1.32-.05.24-.01h.16l.06.01h8.16v-.83H6.18l-.01-2.75-.02-.37.05-.34.11-.31.17-.28.25-.26.31-.23.38-.2.44-.18.51-.15.58-.12.64-.1.71-.06.77-.04.84-.02%201.27.05zm-6.3%201.98l-.23.33-.08.41.08.41.23.34.33.22.41.09.41-.09.33-.22.23-.34.08-.41-.08-.41-.23-.33-.33-.22-.41-.09-.41.09zm13.09%203.95l.28.06.32.12.35.18.36.27.36.35.35.47.32.59.28.73.21.88.14%201.04.05%201.23-.06%201.23-.16%201.04-.24.86-.32.71-.36.57-.4.45-.42.33-.42.24-.4.16-.36.09-.32.05-.24.02-.16-.01h-8.22v.82h5.84l.01%202.76.02.36-.05.34-.11.31-.17.29-.25.25-.31.24-.38.2-.44.17-.51.15-.58.13-.64.09-.71.07-.77.04-.84.01-1.27-.04-1.07-.14-.9-.2-.73-.25-.59-.3-.45-.33-.34-.34-.25-.34-.16-.33-.1-.3-.04-.25-.02-.2.01-.13v-5.34l.05-.64.13-.54.21-.46.26-.38.3-.32.33-.24.35-.2.35-.14.33-.1.3-.06.26-.04.21-.02.13-.01h5.84l.69-.05.59-.14.5-.21.41-.28.33-.32.27-.35.2-.36.15-.36.1-.35.07-.32.04-.28.02-.21V6.07h2.09l.14.01zm-6.47%2014.25l-.23.33-.08.41.08.41.23.33.33.23.41.08.41-.08.33-.23.23-.33.08-.41-.08-.41-.23-.33-.33-.23-.41-.08-.41.08z%22%2F%3E%3C%2Fsvg%3E","react":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3EReact%3C%2Ftitle%3E%3Cpath%20d%3D%22M14.23%2012.004a2.236%202.236%200%200%201-2.235%202.236%202.236%202.236%200%200%201-2.236-2.236%202.236%202.236%200%200%201%202.235-2.236%202.236%202.236%200%200%201%202.236%202.236zm2.648-10.69c-1.346%200-3.107.96-4.888%202.622-1.78-1.653-3.542-2.602-4.887-2.602-.41%200-.783.093-1.106.278-1.375.793-1.683%203.264-.973%206.365C1.98%208.917%200%2010.42%200%2012.004c0%201.59%201.99%203.097%205.043%204.03-.704%203.113-.39%205.588.988%206.38.32.187.69.275%201.102.275%201.345%200%203.107-.96%204.888-2.624%201.78%201.654%203.542%202.603%204.887%202.603.41%200%20.783-.09%201.106-.275%201.374-.792%201.683-3.263.973-6.365C22.02%2015.096%2024%2013.59%2024%2012.004c0-1.59-1.99-3.097-5.043-4.032.704-3.11.39-5.587-.988-6.38-.318-.184-.688-.277-1.092-.278zm-.005%201.09v.006c.225%200%20.406.044.558.127.666.382.955%201.835.73%203.704-.054.46-.142.945-.25%201.44-.96-.236-2.006-.417-3.107-.534-.66-.905-1.345-1.727-2.035-2.447%201.592-1.48%203.087-2.292%204.105-2.295zm-9.77.02c1.012%200%202.514.808%204.11%202.28-.686.72-1.37%201.537-2.02%202.442-1.107.117-2.154.298-3.113.538-.112-.49-.195-.964-.254-1.42-.23-1.868.054-3.32.714-3.707.19-.09.4-.127.563-.132zm4.882%203.05c.455.468.91.992%201.36%201.564-.44-.02-.89-.034-1.345-.034-.46%200-.915.01-1.36.034.44-.572.895-1.096%201.345-1.565zM12%208.1c.74%200%201.477.034%202.202.093.406.582.802%201.203%201.183%201.86.372.64.71%201.29%201.018%201.946-.308.655-.646%201.31-1.013%201.95-.38.66-.773%201.288-1.18%201.87-.728.063-1.466.098-2.21.098-.74%200-1.477-.035-2.202-.093-.406-.582-.802-1.204-1.183-1.86-.372-.64-.71-1.29-1.018-1.946.303-.657.646-1.313%201.013-1.954.38-.66.773-1.286%201.18-1.868.728-.064%201.466-.098%202.21-.098zm-3.635.254c-.24.377-.48.763-.704%201.16-.225.39-.435.782-.635%201.174-.265-.656-.49-1.31-.676-1.947.64-.15%201.315-.283%202.015-.386zm7.26%200c.695.103%201.365.23%202.006.387-.18.632-.405%201.282-.66%201.933-.2-.39-.41-.783-.64-1.174-.225-.392-.465-.774-.705-1.146zm3.063.675c.484.15.944.317%201.375.498%201.732.74%202.852%201.708%202.852%202.476-.005.768-1.125%201.74-2.857%202.475-.42.18-.88.342-1.355.493-.28-.958-.646-1.956-1.1-2.98.45-1.017.81-2.01%201.085-2.964zm-13.395.004c.278.96.645%201.957%201.1%202.98-.45%201.017-.812%202.01-1.086%202.964-.484-.15-.944-.318-1.37-.5-1.732-.737-2.852-1.706-2.852-2.474%200-.768%201.12-1.742%202.852-2.476.42-.18.88-.342%201.356-.494zm11.678%204.28c.265.657.49%201.312.676%201.948-.64.157-1.316.29-2.016.39.24-.375.48-.762.705-1.158.225-.39.435-.788.636-1.18zm-9.945.02c.2.392.41.783.64%201.175.23.39.465.772.705%201.143-.695-.102-1.365-.23-2.006-.386.18-.63.406-1.282.66-1.933zM17.92%2016.32c.112.493.2.968.254%201.423.23%201.868-.054%203.32-.714%203.708-.147.09-.338.128-.563.128-1.012%200-2.514-.807-4.11-2.28.686-.72%201.37-1.536%202.02-2.44%201.107-.118%202.154-.3%203.113-.54zm-11.83.01c.96.234%202.006.415%203.107.532.66.905%201.345%201.727%202.035%202.446-1.595%201.483-3.092%202.295-4.11%202.295-.22-.005-.406-.05-.553-.132-.666-.38-.955-1.834-.73-3.703.054-.46.142-.944.25-1.438zm4.56.64c.44.02.89.034%201.345.034.46%200%20.915-.01%201.36-.034-.44.572-.895%201.095-1.345%201.565-.455-.47-.91-.993-1.36-1.565z%22%2F%3E%3C%2Fsvg%3E","sqlite":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3ESQLite%3C%2Ftitle%3E%3Cpath%20d%3D%22M21.678.521c-1.032-.92-2.28-.55-3.513.544a8.71%208.71%200%200%200-.547.535c-2.109%202.237-4.066%206.38-4.674%209.544.237.48.422%201.093.544%201.561a13.044%2013.044%200%200%201%20.164.703s-.019-.071-.096-.296l-.05-.146a1.689%201.689%200%200%200-.033-.08c-.138-.32-.518-.995-.686-1.289-.143.423-.27.818-.376%201.176.484.884.778%202.4.778%202.4s-.025-.099-.147-.442c-.107-.303-.644-1.244-.772-1.464-.217.804-.304%201.346-.226%201.478.152.256.296.698.422%201.186.286%201.1.485%202.44.485%202.44l.017.224a22.41%2022.41%200%200%200%20.056%202.748c.095%201.146.273%202.13.5%202.657l.155-.084c-.334-1.038-.47-2.399-.41-3.967.09-2.398.642-5.29%201.661-8.304%201.723-4.55%204.113-8.201%206.3-9.945-1.993%201.8-4.692%207.63-5.5%209.788-.904%202.416-1.545%204.684-1.931%206.857.666-2.037%202.821-2.912%202.821-2.912s1.057-1.304%202.292-3.166c-.74.169-1.955.458-2.362.629-.6.251-.762.337-.762.337s1.945-1.184%203.613-1.72C21.695%207.9%2024.195%202.767%2021.678.521m-18.573.543A1.842%201.842%200%200%200%201.27%202.9v16.608a1.84%201.84%200%200%200%201.835%201.834h9.418a22.953%2022.953%200%200%201-.052-2.707c-.006-.062-.011-.141-.016-.2a27.01%2027.01%200%200%200-.473-2.378c-.121-.47-.275-.898-.369-1.057-.116-.197-.098-.31-.097-.432%200-.12.015-.245.037-.386a9.98%209.98%200%200%201%20.234-1.045l.217-.028c-.017-.035-.014-.065-.031-.097l-.041-.381a32.8%2032.8%200%200%201%20.382-1.194l.2-.019c-.008-.016-.01-.038-.018-.053l-.043-.316c.63-3.28%202.587-7.443%204.8-9.791.066-.069.133-.128.198-.194Z%22%2F%3E%3C%2Fsvg%3E","streamlit":"data:image/svg+xml,%3Csvg%20role%3D%22img%22%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ctitle%3EStreamlit%3C%2Ftitle%3E%3Cpath%20d%3D%22M16.673%2011.32l6.862-3.618c.233-.136.554.12.442.387L20.463%2017.1zm-8.556-.229l3.473-5.187c.203-.328.578-.316.793-.028l7.886%2011.75zm-3.375%207.25c-.28%200-.835-.284-.993-.716l-3.72-9.46c-.118-.331.139-.614.48-.464l19.474%2010.306c-.149.147-.453.337-.72.334z%22%2F%3E%3C%2Fsvg%3E"};
    var mp = document.createElement('div');
    mp.className = 'mp';
    mp.id = 'v8-mp';
    mp.setAttribute('aria-hidden', 'true');
    var layers = '';
    for (var li = 1; li <= 8; li += 1) layers += '<i class="mp__ly" style="--n:' + li + '"></i>';
    mp.innerHTML =
      '<div class="mp__inner">' +
        '<span class="mp__glow"></span>' +
        '<span class="mp__shadow"></span>' +
        '<span class="mp__tilt"><span class="mp__spin"><span class="mp__puck">' + layers +
          '<span class="mp__ly mp__ly--top"><i class="mp__logo"></i><i class="mp__shine"></i></span>' +
        '</span></span></span>' +
        '<svg class="mp__star mp__star--a" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c.8 6.4 3.6 9.2 12 10.8v1.6C15.6 14 12.8 16.8 12 24h-1.6C9.6 16.8 6.8 14 0 12.4v-1.6C6.8 9.2 9.6 6.4 10.4 0Z" transform="translate(.8 0)"/></svg>' +
        '<svg class="mp__star mp__star--b" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c.8 6.4 3.6 9.2 12 10.8v1.6C15.6 14 12.8 16.8 12 24h-1.6C9.6 16.8 6.8 14 0 12.4v-1.6C6.8 9.2 9.6 6.4 10.4 0Z" transform="translate(.8 0)"/></svg>' +
      '</div>';
    document.body.appendChild(mp);
    /* tech logos are inlined above (LOGO_DATA) — zero network wait on hover/tap */

    var curKey = null, curEl = null, hovered = null, lastTouch = 0;

    var MORPH_SEL = '.morph,.morph-chip';
    function morphList() {
      return Array.prototype.slice.call(document.querySelectorAll(MORPH_SEL));
    }
    function place(el) {
      var r = el.getBoundingClientRect();
      var x = r.left + r.width / 2;
      var margin = window.innerWidth < 520 ? 46 : 58;
      x = Math.max(margin, Math.min(window.innerWidth - margin, x));
      mp.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + (r.top + 10).toFixed(1) + 'px,0)';
    }
    function open(el) {
      var key = el.getAttribute('data-morph'), t = TECH[key];
      if (!t) return;
      if (curEl === el && mp.classList.contains('is-on')) { place(el); return; }
      curKey = key; curEl = el;
      mp.style.setProperty('--mc', t.c);
      mp.style.setProperty('--ink', t.ink);
      mp.style.setProperty('--logo', 'url("' + (LOGO_DATA[key] || ('logos/' + key + '.svg')) + '")');
      mp.style.setProperty('--tx', '10deg');
      mp.style.setProperty('--ty', '0deg');
      place(el);
      if (!mp.classList.contains('is-on')) {
        void mp.offsetWidth;
        mp.classList.add('is-on');
      }
      root.classList.add('morph-focus');
      root.style.setProperty('--mp', t.c);
      morphList().forEach(function (m) {
        m.classList.toggle('is-live', m === el);
        m.classList.toggle('is-key', m !== el && m.getAttribute('data-morph') === key);
      });
      Array.prototype.forEach.call(document.querySelectorAll('.hero-tag'), function (tag) {
        var h = (tag.getAttribute('href') || '').replace('#', '');
        var on = h && t.rel && t.rel.indexOf(h) >= 0;
        tag.classList.toggle('is-related', !!on);
        if (on) tag.style.setProperty('--mc', t.c); else tag.style.removeProperty('--mc');
      });
    }
    function close() {
      if (!curEl) return;
      curKey = null; curEl = null;
      mp.classList.remove('is-on');
      root.classList.remove('morph-focus');
      root.style.removeProperty('--mp');
      morphList().forEach(function (m) { m.classList.remove('is-live', 'is-key'); });
      Array.prototype.forEach.call(document.querySelectorAll('.hero-tag.is-related'), function (tag) {
        tag.classList.remove('is-related'); tag.style.removeProperty('--mc');
      });
    }

    /* language switch (or any re-render of the bio) re-wraps the tech words */
    var mo = new MutationObserver(function () {
      wrapTech(bioHost);
      wrapTech(stackHost);
      wrapTech(aboutHost);
      if (curEl && !document.contains(curEl)) close();
    });
    if (bioHost) mo.observe(bioHost, { childList: true, subtree: true });
    if (stackHost) mo.observe(stackHost, { childList: true, subtree: true });
    if (aboutHost) mo.observe(aboutHost, { childList: true, subtree: true });

    /* delegated so wrapped words keep working after every language switch */
    document.addEventListener('pointerover', function (e) {
      if (e.pointerType === 'touch') return;
      var m = e.target.closest && e.target.closest(MORPH_SEL);
      if (m && m !== hovered) { hovered = m; open(m); }
    });
    document.addEventListener('pointerout', function (e) {
      if (e.pointerType === 'touch') return;
      var m = e.target.closest && e.target.closest(MORPH_SEL);
      if (!m || m !== hovered) return;
      var to = e.relatedTarget;
      var toM = to && to.closest ? to.closest(MORPH_SEL) : null;
      if (toM === m) return;
      hovered = null;
      if (curEl === m) close();
    });
    document.addEventListener('pointerdown', function (e) {
      var m = e.target.closest && e.target.closest(MORPH_SEL);
      if (e.pointerType === 'touch') {
        lastTouch = Date.now();
        if (!m) { if (curEl) close(); return; }
        e.preventDefault();
        if (curEl === m) close(); else open(m);
        return;
      }
      if (!m && curEl) close();
    }, true);
    document.addEventListener('focusin', function (e) {
      var m = e.target.closest && e.target.closest(MORPH_SEL);
      if (m && Date.now() - lastTouch > 700) open(m);
    });
    document.addEventListener('focusout', function (e) {
      var m = e.target.closest && e.target.closest(MORPH_SEL);
      if (m && curEl === m) { hovered = null; close(); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && curEl) close(); });
    window.addEventListener('pointermove', function (e) {
      if (!curEl || e.pointerType === 'touch') return;
      var r = curEl.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) / Math.max(r.width, 42);
      var dy = (e.clientY - (r.top + r.height / 2)) / 30;
      dx = Math.max(-1.4, Math.min(1.4, dx));
      dy = Math.max(-1.2, Math.min(1.2, dy));
      mp.style.setProperty('--ty', (dx * 24).toFixed(1) + 'deg');
      mp.style.setProperty('--tx', (10 - dy * 15).toFixed(1) + 'deg');
    }, { passive: true });
    window.addEventListener('resize', function () { if (curEl) place(curEl); }, { passive: true });
    return close;
  })();

  /* =====================================================================
     4. preview asset paths — site.js builds img URLs relative to the root
     ===================================================================== */
  (function fixAssets() {
    if (location.pathname.indexOf('brief-v8') === -1) return; /* root deploy: paths already correct */
    function fix(img) {
      var src = img.getAttribute('src') || '';
      if (/^assets\//.test(src)) img.setAttribute('src', '../../' + src);
      var ss = img.getAttribute('srcset') || '';
      if (/(^|,\s*)assets\//.test(ss)) img.setAttribute('srcset', ss.replace(/(^|,\s*)assets\//g, '$1../../assets/'));
    }
    function scan(node) {
      if (!node || node.nodeType !== 1) return;
      if (node.tagName === 'IMG') fix(node);
      if (node.querySelectorAll) Array.prototype.forEach.call(node.querySelectorAll('img'), fix);
    }
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.type === 'attributes') { fix(m.target); return; }
        Array.prototype.forEach.call(m.addedNodes, scan);
      });
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
    if (document.body) scan(document.body);
  })();

  /* =====================================================================
     3b. PANEL COLOUR-FILL — the clicked tab/trigger turns into a solid
         sheet in that panel's accent, fills the viewport, then melts away
         to reveal the panel underneath. The panel itself still opens
         instantly (no page fade, no slide, no delay).
     ===================================================================== */
  (function panelMorph() {
    /* reduced motion is handled inside fill() as a short fade — never skip the
       whole opener, or tab transitions vanish entirely on those phones */
    var ov = document.createElement('div');
    ov.className = 'v8-morph';
    ov.id = 'v8-morph';
    ov.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ov);

    var COLORS = {
      work: { dark: '#c8f24a', light: '#9bd622' },
      experience: { dark: '#3fd6c5', light: '#2cc4b2' },
      videos: { dark: '#ff8a74', light: '#ff9d86' },
      about: { dark: '#b9a6ff', light: '#b9a6ff' },
      contact: { dark: '#f4c14f', light: '#f4c14f' }
    };
    var t1 = 0, t2 = 0, raf = 0, lastOpen = '', outgoingEl = null;

    /* timing (matched to the reference video): the tab's pill fills out to a
       full-bleed sheet (.64s, corners easing linearly so they stay big and round
       until the end) → brief hold → the colour washes away over the panel (.38s). */
    var EXPAND = 640, HOLD = 40, FADE = 380, CLEAN = EXPAND + HOLD + FADE + 60; /* 1120ms */
    var EASE = 'cubic-bezier(.25,.46,.45,.94)';

    function fill(name, rect) {
      lastOpen = name; /* any fill (click, hash, popstate) counts as the open panel */
      var theme = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      var col = (COLORS[name] || COLORS.work)[theme];
      var vw = window.innerWidth, vh = window.innerHeight;
      var r = rect || { left: vw / 2 - 58, top: vh / 2 - 24, width: 116, height: 48 };
      var w = Math.max(44, Math.min(vw - 16, r.width));
      var h = Math.max(28, Math.min(vh - 16, r.height));
      var x = Math.max(8, Math.min(vw - 8 - w, r.left));
      var y = Math.max(8, Math.min(vh - 8 - h, r.top));

      clearTimeout(t1);
      clearTimeout(t2);
      cancelAnimationFrame(raf);
      if (reduce) {
        /* reduced motion: no travelling pill — one short full-screen fade wash */
        root.classList.add('v8-filling');
        ov.style.transition = 'none';
        ov.style.visibility = 'visible';
        ov.style.background = col;
        ov.style.left = '0px';
        ov.style.top = '0px';
        ov.style.width = vw + 'px';
        ov.style.height = vh + 'px';
        ov.style.borderRadius = '0px';
        ov.style.opacity = '1';
        void ov.offsetWidth;
        raf = requestAnimationFrame(function () {
          ov.style.transition = 'opacity 220ms ease';
          ov.style.opacity = '0';
          t2 = setTimeout(function () { root.classList.remove('v8-filling'); }, 40);
          t1 = setTimeout(function () {
            root.classList.remove('v8-filling');
            if (outgoingEl) outgoingEl.classList.remove('v8-outgoing');
            outgoingEl = null;
            ov.style.transition = 'none';
            ov.style.opacity = '0';
            ov.style.width = '0px';
            ov.style.height = '0px';
            ov.style.borderRadius = '480px';
          }, 300);
        });
        return;
      }
      /* the panel being left stays visible under the opening colour (no home flash
         between tabs); only the incoming panel is held back until the fade. Clicks
         run in capture phase, so the outgoing panel is still .is-open here; on
         hash/popstate routing it is already .is-leaving instead. */
      var targetPanel = document.getElementById('panel-' + name);
      var prevOutgoing = outgoingEl;
      outgoingEl = null;
      if (prevOutgoing && prevOutgoing !== targetPanel) outgoingEl = prevOutgoing;
      else if (prevOutgoing) prevOutgoing.classList.remove('v8-outgoing');
      if (!outgoingEl) {
        var openPanel = document.querySelector('.panel.is-open');
        outgoingEl = (openPanel && openPanel !== targetPanel) ? openPanel : document.querySelector('.panel.is-leaving');
        if (outgoingEl === targetPanel) outgoingEl = null;
      }
      if (outgoingEl) outgoingEl.classList.add('v8-outgoing');
      /* keep the incoming panel hidden while the colour opens over the old page;
         it is revealed as the colour fades out at the end of the hold. */
      root.classList.add('v8-filling');
      ov.style.transition = 'none';
      ov.style.visibility = 'visible';
      ov.style.background = col;
      ov.style.left = x + 'px';
      ov.style.top = y + 'px';
      ov.style.width = w + 'px';
      ov.style.height = h + 'px';
      ov.style.borderRadius = '480px';
      ov.style.opacity = '1';
      ov.style.boxShadow = '0 18px 55px -10px ' + col;
      void ov.offsetWidth;

      raf = requestAnimationFrame(function () {
        ov.style.transition =
          'left ' + EXPAND + 'ms ' + EASE + ',' +
          'top ' + EXPAND + 'ms ' + EASE + ',' +
          'width ' + EXPAND + 'ms ' + EASE + ',' +
          'height ' + EXPAND + 'ms ' + EASE + ',' +
          'border-radius ' + EXPAND + 'ms linear,' +
          'box-shadow ' + EXPAND + 'ms ease,' +
          'opacity ' + FADE + 'ms ease ' + (EXPAND + HOLD) + 'ms';
        ov.style.left = '0px';
        ov.style.top = '0px';
        ov.style.width = vw + 'px';
        ov.style.height = vh + 'px';
        ov.style.borderRadius = '0px';
        ov.style.boxShadow = '0 0 0 rgba(0,0,0,0)';
        ov.style.opacity = '0';
        t2 = setTimeout(function () {
          root.classList.remove('v8-filling');
          if (outgoingEl) outgoingEl.classList.remove('v8-outgoing');
          outgoingEl = null;
        }, EXPAND + HOLD);
        t1 = setTimeout(function () {
          root.classList.remove('v8-filling');
          if (outgoingEl) outgoingEl.classList.remove('v8-outgoing');
          outgoingEl = null;
          ov.style.transition = 'none';
          ov.style.opacity = '0';
          ov.style.left = '0px';
          ov.style.top = '0px';
          ov.style.width = '0px';
          ov.style.height = '0px';
          ov.style.borderRadius = '480px';
        }, CLEAN);
      });
    }
    /* capture phase: runs before the site's own panel router handles the link */
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var link = e.target && e.target.closest ? e.target.closest('[data-panel-link]') : null;
      if (!link || link.hasAttribute('data-soon')) return;
      var name = link.getAttribute('data-panel-link');
      if (!name || !document.getElementById('panel-' + name)) return;
      fill(name, link.getBoundingClientRect());
    }, true);

    /* back/forward hash routing also opens panels without a click: anchor the fill to the
       panel's active tab (or the home trigger) so it still grows out of the right spot. */
    function anchorRect(name) {
      var panel = document.getElementById('panel-' + name);
      var el = panel && (panel.querySelector('.panel-tabs a[aria-current="page"]') || panel.querySelector('.panel-tabs [data-panel-link="' + name + '"]'));
      if (el && el.getClientRects().length) return el.getBoundingClientRect();
      var triggers = document.querySelectorAll('#main [data-panel-link="' + name + '"]');
      for (var i = 0; i < triggers.length; i += 1) {
        if (triggers[i].getClientRects().length) return triggers[i].getBoundingClientRect();
      }
      return null;
    }
    function fromLocation() {
      var hash = (location.hash || '').replace(/^#/, '');
      var map = { work: 'work', align: 'work', 'dental-palace': 'work', experience: 'experience', videos: 'videos', about: 'about', contact: 'contact' };
      var name = map[hash] || '';
      if (name && name !== lastOpen) fill(name, anchorRect(name));
      lastOpen = name;
    }
    window.addEventListener('popstate', function () { setTimeout(fromLocation, 0); });
    window.addEventListener('hashchange', function () { setTimeout(fromLocation, 0); });
  })();

  /* =====================================================================
     5. WORK HOVER — only the Work chip (and the sheet itself) opens a
        samouly-style vertical project sheet; previews float outside the
        sheet in #v8-preview. ANYFIX is a text-only "coming soon" row.
     ===================================================================== */
  (function workFly() {
    var wrap = document.querySelector('.jump-work-wrap');
    var chip = wrap && wrap.querySelector('a.v8-work');
    var fly = document.getElementById('v8-fly');
    var pv = document.getElementById('v8-preview');
    if (!wrap || !chip || !fly || !pv) return;
    /* keep the sheet at body level so position:fixed is always viewport-relative
       (ancestor transforms during the hero entrance use would otherwise offset it) */
    if (fly.parentElement !== document.body) document.body.appendChild(fly);
    var rows = Array.prototype.slice.call(fly.querySelectorAll('.v8-fly__i'));
    var allLink = fly.querySelector('.v8-fly__all');
    var closeTimer = 0, isOpen = false, pvOn = false, raf = 0;

    function canHover() {
      if (window.innerWidth <= 720) return false;
      if (window.matchMedia && window.matchMedia('(hover: none)').matches) return false;
      return true;
    }
    function pick(row) {
      var id = row && row.getAttribute('data-proj');
      if (!id) return;
      fly.setAttribute('data-proj', id);
      pv.setAttribute('data-proj', id);
      rows.forEach(function (r) { r.classList.toggle('is-on', r === row); });
    }
    function showPv(row) {
      pick(row);
      pvOn = true;
      pv.classList.add('is-open');
      place();
    }
    function hidePv() {
      pvOn = false;
      pv.classList.remove('is-open');
      rows.forEach(function (r) { r.classList.remove('is-on'); });
    }
    function place() {
      raf = 0;
      if (!isOpen) return;
      var vw = window.innerWidth, vh = window.innerHeight;
      if (vw <= 720) { closeSheet(); return; }
      var cr = chip.getBoundingClientRect();
      var gap = 10, edge = 12;
      var sw = fly.offsetWidth || 320, sh = fly.offsetHeight || 260;
      var x = cr.left + cr.width / 2 - sw / 2;
      x = Math.max(edge, Math.min(vw - edge - sw, x));
      var belowTop = cr.bottom + gap, aboveTop = cr.top - gap - sh;
      var side = 'bottom', top = belowTop;
      if (belowTop + sh > vh - 14) {
        if (aboveTop >= 14) { top = aboveTop; side = 'top'; }
        else {
          var roomBelow = vh - 14 - belowTop, roomAbove = cr.top - gap - 14;
          if (roomAbove > roomBelow) { side = 'top'; top = Math.max(14, Math.min(vh - 14 - sh, aboveTop)); }
          else { side = 'bottom'; top = Math.max(14, Math.min(vh - 14 - sh, belowTop)); }
        }
      }
      fly.setAttribute('data-side', side);
      fly.style.left = Math.round(x) + 'px';
      fly.style.top = Math.round(top) + 'px';
      var notch = Math.max(26, Math.min(sw - 26, cr.left + cr.width / 2 - x));
      fly.style.setProperty('--notch-x', notch.toFixed(1) + 'px');

      /* floating previews: preferred side (LTR left / RTL right), else the other side, else shrink/hide */
      var rtl = (window.getComputedStyle ? window.getComputedStyle(root).direction : root.getAttribute('dir')) === 'rtl';
      var roomL = x - 16, roomR = vw - (x + sw) - 16;
      var pref = rtl ? 'right' : 'left', alt = rtl ? 'left' : 'right';
      var roomPref = pref === 'left' ? roomL : roomR;
      var roomAlt = alt === 'left' ? roomL : roomR;
      var pw = Math.round(Math.max(186, Math.min(360, vw * 0.26)));
      var ph = Math.round(pw * 0.68);
      var sidePick = '';
      if (roomPref >= pw + 8) sidePick = pref;
      else if (roomAlt >= pw + 8) sidePick = alt;
      else {
        var roomMax = Math.max(roomPref, roomAlt);
        if (roomMax >= 172) {
          sidePick = roomPref >= roomAlt ? pref : alt;
          pw = Math.floor(roomMax - 10);
          ph = Math.round(pw * 0.68);
        }
      }
      if (!sidePick) {
        pv.classList.add('is-off');
        pv.classList.remove('is-open');
      } else {
        pv.classList.remove('is-off');
        pv.classList.toggle('is-narrow', pw < 250);
        pv.setAttribute('data-side', sidePick);
        var px = sidePick === 'left' ? x - 16 - pw : x + sw + 16;
        px = Math.max(8, Math.min(vw - 8 - pw, px));
        var py = Math.max(14, Math.min(vh - 14 - ph, top + sh / 2 - ph / 2));
        pv.style.width = pw + 'px';
        pv.style.height = ph + 'px';
        pv.style.left = Math.round(px) + 'px';
        pv.style.top = Math.round(py) + 'px';
      }
    }
    function schedule() {
      if (raf) return;
      raf = requestAnimationFrame(place);
    }
    function openSheet() {
      if (!canHover()) return;
      clearTimeout(closeTimer);
      if (isOpen) return;
      isOpen = true;
      wrap.classList.add('is-open');
      chip.setAttribute('aria-expanded', 'true');
      fly.removeAttribute('inert');
      fly.classList.add('is-open');
      hidePv(); /* no project preview yet: it only appears when a project row itself is hovered/focused */
      place();
    }
    function closeSheet() {
      clearTimeout(closeTimer);
      if (!isOpen) return;
      isOpen = false;
      wrap.classList.remove('is-open');
      chip.setAttribute('aria-expanded', 'false');
      fly.classList.remove('is-open');
      fly.setAttribute('inert', '');
      pvOn = false;
      pv.classList.remove('is-open');
    }
    function later() {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(closeSheet, 220);
    }
    function stay() { clearTimeout(closeTimer); }

    chip.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') { openSheet(); hidePv(); } });
    chip.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') later(); });
    fly.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') { stay(); } });
    fly.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') { hidePv(); later(); } });
    fly.addEventListener('pointerdown', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.v8-fly__i') : null;
      if (row) pick(row);
    });
    rows.forEach(function (row) {
      row.addEventListener('pointerenter', function () { showPv(row); });
      row.addEventListener('pointerleave', function () { hidePv(); });
      row.addEventListener('focus', function () { showPv(row); });
      row.addEventListener('blur', function () { hidePv(); });
      row.addEventListener('click', function (e) {
        pick(row);
        if (row.hasAttribute('data-soon')) {
          e.preventDefault();
          return;
        }
        closeSheet();
      });
    });
    if (allLink) allLink.addEventListener('click', closeSheet);
    function onFocusOut(e) {
      var to = e.relatedTarget;
      if (!to || (!wrap.contains(to) && !fly.contains(to))) {
        var hov = wrap.matches(':hover') || fly.matches(':hover');
        if (!hov) closeSheet();
      }
    }
    function onKey(e) {
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        closeSheet();
        chip.focus();
        return;
      }
      if (!isOpen) return;
      var cur = rows.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (cur < 0) return;
        e.preventDefault();
        var next = (cur + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
        rows[next].focus();
      }
    }
    wrap.addEventListener('focusout', onFocusOut);
    fly.addEventListener('focusout', onFocusOut);
    wrap.addEventListener('keydown', onKey);
    fly.addEventListener('keydown', onKey);
    chip.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' && !isOpen) {
        e.preventDefault();
        openSheet();
        if (isOpen && rows.length) rows[0].focus();
      }
    });
    document.addEventListener('click', function (e) {
      if (!isOpen || wrap.contains(e.target) || fly.contains(e.target)) return;
      var link = e.target && e.target.closest ? e.target.closest('[data-panel-link]') : null;
      if (link) closeSheet();
    }, true);
    window.addEventListener('resize', function () { if (isOpen) schedule(); });
    window.addEventListener('scroll', function () { if (isOpen) schedule(); }, true);
    window.addEventListener('hashchange', closeSheet);
    if (window.matchMedia) {
      var onMq = function () { if (!canHover()) closeSheet(); };
      try {
        window.matchMedia('(hover: none)').addEventListener('change', onMq);
        window.matchMedia('(max-width: 720px)').addEventListener('change', onMq);
      } catch (e) {}
    }
  })();

  /* =====================================================================
     5c. ASK ME ANYTHING — open Q&A wired to X
     ---------------------------------------------------------------------
     Static-safe defaults (no secrets in this file):
       window.V8_ASK = {
         askEndpoint: '',    // POST {question, lang, page} -> {ok, item?}
         listEndpoint: '',   // GET -> {items:[{id, question, asker, answer, tweetId, answerUrl}]}
         answerEndpoint: '', // optional POST {id, answer, mode:'quote'|'reply'} -> {ok, url?}
         xClientId: '',      // public OAuth 2.0 PKCE client id (owner sign-in + direct X API calls)
         xRedirectUri: '',   // defaults to this page's origin + pathname
         ownerHandle: 'ziadassahi'
       }
     Without an endpoint, questions open X compose (intent) addressed to the
     owner; the feed still records them on this device. Owner sign-in appears
     once xClientId or answerEndpoint is configured. Never put an app secret,
     client secret or bearer token here.
     ===================================================================== */
  (function askMe() {
    var rootEl = document.documentElement;
    var dialog = document.getElementById('v8-ask');
    if (!dialog) return;
    var sheet = dialog.querySelector('.v8-ask__sheet');
    var form = document.getElementById('v8-ask-form');
    var input = document.getElementById('v8-ask-input');
    var barForm = document.getElementById('v8-askbar-form');
    var barInput = document.getElementById('v8-askbar-input');
    var toggles = Array.prototype.slice.call(document.querySelectorAll('[data-ask-toggle]'));
    var closeBtn = dialog.querySelector('[data-ask-close]');
    var statusEl = document.getElementById('v8-ask-status');
    var feedEl = document.getElementById('v8-ask-feed');
    var emptyEl = document.getElementById('v8-ask-empty');
    var ownerBox = document.getElementById('v8-ask-owner');
    var ownerBar = document.getElementById('v8-ask-owner-bar');
    var ownerBtn = document.getElementById('v8-ask-connect');
    var countEl = document.getElementById('v8-ask-count');
    var xlink = document.getElementById('v8-ask-xlink');
    var localKey = 'v8-ask-items-v1';
    var tokenKey = 'v8-ask-x-token';
    var oauthKey = 'v8-ask-oauth';
    var items = [];
    var busy = false;

    function cfg(key, fallback) {
      var c = window.V8_ASK;
      if (c && c[key] !== undefined && c[key] !== null && c[key] !== '') return c[key];
      /* on a Cloudflare Pages deploy the backend lives same-origin under /api —
         localhost previews keep the no-backend intent/local flow */
      if (typeof location !== 'undefined' && /\.pages\.dev$/.test(location.hostname)) {
        if (key === 'askEndpoint') return '/api/ask';
        if (key === 'listEndpoint') return '/api/questions';
        if (key === 'answerEndpoint') return '/api/answer';
      }
      /* the is-a.dev domain is served by GitHub Pages; its API lives on Cloudflare */
      if (typeof location !== 'undefined' && location.hostname === 'ziadassahi.is-a.dev') {
        if (key === 'askEndpoint') return 'https://ziadassahi.pages.dev/api/ask';
        if (key === 'listEndpoint') return 'https://ziadassahi.pages.dev/api/questions';
        if (key === 'answerEndpoint') return 'https://ziadassahi.pages.dev/api/answer';
      }
      return fallback || '';
    }
    function adminToken() {
      try { return sessionStorage.getItem('v8-ask-admin') || ''; } catch (e) { return ''; }
    }
    function lang() { return rootEl.getAttribute('lang') || 'en'; }
    function t(key, fallback) {
      var I = window.SITE_I18N || {};
      var d = I[lang()] || I.en || {};
      return (typeof d[key] === 'string' && d[key]) || fallback || key;
    }
    function el(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined && text !== null) n.textContent = text;
      return n;
    }
    function setStatus(text, kind) {
      if (!statusEl) return;
      statusEl.textContent = text || '';
      statusEl.setAttribute('data-kind', kind || '');
      statusEl.hidden = !text;
    }
    function readLocal() {
      try {
        var raw = JSON.parse(localStorage.getItem(localKey) || '[]');
        return Array.isArray(raw) ? raw : [];
      } catch (e) { return []; }
    }
    function writeLocal(list) {
      try { localStorage.setItem(localKey, JSON.stringify(list.slice(0, 40))); } catch (e) {}
    }
    function persistLocalItem(item) {
      var list = readLocal();
      var idx = -1;
      for (var i = 0; i < list.length; i += 1) { if (list[i] && list[i].id === item.id) { idx = i; break; } }
      if (idx >= 0) list[idx] = item; else list.unshift(item);
      writeLocal(list);
    }
    function token() {
      try {
        var raw = sessionStorage.getItem(tokenKey);
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    }
    function saveToken(tok) {
      try {
        if (tok) sessionStorage.setItem(tokenKey, JSON.stringify(tok));
        else sessionStorage.removeItem(tokenKey);
      } catch (e) {}
    }
    function makeId() { return 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function hasText(v) { return typeof v === 'string' && v.trim().length > 0; }
    function isOpen() { return dialog.hasAttribute('open'); }
    function intentUrl(question) {
      var handle = String(cfg('ownerHandle', 'ziadassahi')).replace(/^@/, '');
      var text = '@' + handle + ' ' + (question || '');
      return 'https://x.com/intent/post?text=' + encodeURIComponent(text.trim());
    }
    function syncCount() {
      if (!countEl || !input) return;
      countEl.textContent = (input.value || '').length + ' / 280';
    }
    function syncBarUrl() {
      if (!xlink) return;
      if (!cfg('askEndpoint')) {
        xlink.href = intentUrl('');
        xlink.hidden = false;
      }
    }

    function openPanel(force, skipLoad, noFocus) {
      var next = force === true ? true : (force === false ? false : !isOpen());
      if (next) {
        if (!isOpen()) {
          try { dialog.showModal(); } catch (e) { dialog.setAttribute('open', ''); }
        }
        dialog.classList.add('is-open');
        if (!noFocus && input) setTimeout(function () { try { input.focus(); } catch (e) {} }, 40);
      } else {
        if (isOpen()) {
          try { dialog.close(); } catch (e) { dialog.removeAttribute('open'); }
        }
        dialog.classList.remove('is-open');
      }
      toggles.forEach(function (b) { b.setAttribute('aria-expanded', next ? 'true' : 'false'); });
      if (next && !skipLoad) loadFeed();
    }

    async function loadFeed() {
      var endpoint = cfg('listEndpoint');
      if (endpoint) {
        try {
          var res = await fetch(endpoint, { headers: { Accept: 'application/json' }, credentials: 'omit' });
          if (res.ok) {
            var data = await res.json();
            items = Array.isArray(data) ? data : (Array.isArray(data.items) ? data.items : []);
          } else {
            items = readLocal();
          }
        } catch (e) { items = readLocal(); }
      } else {
        items = readLocal();
      }
      renderFeed();
    }

    function renderOwner() {
      if (!ownerBox || !ownerBar || !ownerBtn) return;
      var tok = token();
      var configured = !!(cfg('xClientId') || cfg('answerEndpoint'));
      var seam = !!adminToken();
      if (!seam) { try { seam = new URLSearchParams(location.search).has('owner'); } catch (e) {} }
      ownerBox.hidden = !tok && !(configured && seam);
      ownerBar.textContent = '';
      ownerBtn.hidden = true;
      ownerBtn.onclick = null;
      if (tok) {
        var who = el('span', 'v8-ask__who');
        who.appendChild(el('i', 'v8-ask__owner-dot'));
        who.appendChild(document.createTextNode(t('ask.connected', 'Connected as') + ' @' + (tok.handle || cfg('ownerHandle', 'ziadassahi'))));
        ownerBar.appendChild(who);
        var out = el('button', 'v8-ask__mini', t('ask.ownerOut', 'Disconnect'));
        out.type = 'button';
        out.addEventListener('click', function () {
          saveToken(null);
          ownerBtn.hidden = true;
          setStatus('', '');
          loadFeed();
        });
        ownerBar.appendChild(out);
        return;
      }
      if (adminToken() && cfg('answerEndpoint')) {
        var who2 = el('span', 'v8-ask__who');
        who2.appendChild(el('i', 'v8-ask__owner-dot'));
        who2.appendChild(document.createTextNode(t('ask.ownerPwOn', 'Owner mode on')));
        ownerBar.appendChild(who2);
        var out2 = el('button', 'v8-ask__mini', t('ask.ownerOut', 'Disconnect'));
        out2.type = 'button';
        out2.addEventListener('click', function () {
          try { sessionStorage.removeItem('v8-ask-admin'); } catch (e) {}
          renderOwner();
          renderFeed();
        });
        ownerBar.appendChild(out2);
        return;
      }
      if (!configured) return;
      ownerBar.appendChild(el('span', 'v8-ask__owner-hint', t('ask.ownerHint', 'Connect X to answer questions and quote them as posts.')));
      if (cfg('xClientId')) {
        ownerBtn.hidden = false;
        ownerBtn.textContent = t('ask.ownerSignIn', 'I’m Ziad — connect X');
        ownerBtn.onclick = startOAuth;
      } else if (cfg('answerEndpoint')) {
        ownerBtn.hidden = false;
        ownerBtn.textContent = t('ask.ownerPw', 'Owner sign-in');
        ownerBtn.onclick = function () {
          var pw = window.prompt(t('ask.ownerPwPrompt', 'Owner password'));
          if (pw) {
            try { sessionStorage.setItem('v8-ask-admin', pw); } catch (e) {}
            renderOwner();
            renderFeed();
          }
        };
      }
    }

    async function postAnswer(item, answerText, mode) {
      var endpoint = cfg('answerEndpoint');
      if (endpoint) {
        try {
          var res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Admin-Password': adminToken() },
            credentials: 'omit',
            body: JSON.stringify({ id: item.id, tweetId: item.tweetId || '', answer: answerText, mode: mode, question: item.question })
          });
          var data = null;
          try { data = await res.json(); } catch (e) {}
          if (!res.ok) return { ok: false, reason: (data && (data.error || data.message)) || t('ask.error', 'Couldn’t send that. Try again, or ask me on X.') };
          return { ok: true, url: (data && (data.url || data.tweetUrl || (data.tweet && data.tweet.url))) || '' };
        } catch (e) { return { ok: false }; }
      }
      var tok = token();
      if (!tok || !tok.access_token) return { ok: false, reason: t('ask.ownerHint', 'Connect X to answer questions and quote them as posts.') };
      if (!item.tweetId) return { ok: false, reason: t('ask.needTweet', 'This question has no tweet to quote yet.') };
      var payload = { text: answerText };
      if (mode === 'quote') payload.quote_tweet_id = String(item.tweetId);
      else payload.reply = { in_reply_to_tweet_id: String(item.tweetId) };
      try {
        var r = await fetch('https://api.x.com/2/tweets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok.access_token },
          body: JSON.stringify(payload)
        });
        var d = null;
        try { d = await r.json(); } catch (e) {}
        if (!r.ok) return { ok: false, reason: (d && (d.detail || d.title || (d.errors && d.errors[0] && d.errors[0].message))) || t('ask.error', 'Couldn’t send that. Try again, or ask me on X.') };
        var tweetId = d && d.data && d.data.id;
        var handle = String(tok.handle || cfg('ownerHandle', 'ziadassahi')).replace(/^@/, '');
        return { ok: true, url: tweetId ? 'https://x.com/' + handle + '/status/' + tweetId : '' };
      } catch (e) { return { ok: false }; }
    }

    function renderFeed() {
      if (!feedEl) return;
      feedEl.textContent = '';
      var tok = token();
      var canPost = !!tok || !!(cfg('answerEndpoint') && adminToken());
      if (emptyEl) emptyEl.hidden = items.length > 0;

      items.forEach(function (item) {
        if (!item || !hasText(item.question)) return;
        var li = el('li', 'v8-ask__item');

        var q = el('div', 'v8-ask__q');
        q.appendChild(el('span', 'v8-ask__mark v8-ask__mark--q', 'Q'));
        var qBody = el('div', 'v8-ask__body');
        var qText = el('p', 'v8-ask__text', item.question);
        qText.dir = 'auto';
        qBody.appendChild(qText);
        qBody.appendChild(el('p', 'v8-ask__meta', hasText(item.asker) ? (t('ask.questionBy', 'asked by') + ' ' + item.asker) : t('ask.question', 'Question')));
        q.appendChild(qBody);
        li.appendChild(q);

        if (hasText(item.answer)) {
          var a = el('div', 'v8-ask__a');
          a.appendChild(el('span', 'v8-ask__mark v8-ask__mark--a', 'A'));
          var aBody = el('div', 'v8-ask__body');
          var aText = el('p', 'v8-ask__text', item.answer);
          aText.dir = 'auto';
          aBody.appendChild(aText);
          if (hasText(item.answerUrl)) {
            var link = el('a', 'v8-ask__link', t('ask.posted', 'Posted on X') + ' ↗');
            link.href = item.answerUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            aBody.appendChild(link);
          }
          a.appendChild(aBody);
          li.appendChild(a);
        } else {
          var pend = el('div', 'v8-ask__pending');
          pend.appendChild(el('i', 'v8-ask__pulse'));
          pend.appendChild(document.createTextNode(item.status === 'x' ? t('ask.sentX', 'Opened in X compose') : t('ask.pending', 'Waiting for an answer')));
          li.appendChild(pend);
        }

        if (canPost && !hasText(item.answer)) {
          var box = el('div', 'v8-ask__answer-box');
          var ta = el('textarea', 'v8-ask__answer');
          ta.rows = 2;
          ta.maxLength = 280;
          ta.placeholder = t('ask.answerPh', 'Write your answer…');
          ta.setAttribute('aria-label', t('ask.answerPh', 'Write your answer…'));
          var actions = el('div', 'v8-ask__answer-actions');
          var quote = el('button', 'v8-ask__post v8-ask__post--quote', t('ask.quote', 'Quote on X'));
          quote.type = 'button';
          var reply = el('button', 'v8-ask__post', t('ask.reply', 'Reply on X'));
          reply.type = 'button';
          var note = el('span', 'v8-ask__answer-note', '');
          actions.appendChild(quote);
          actions.appendChild(reply);
          actions.appendChild(note);
          box.appendChild(ta);
          box.appendChild(actions);
          li.appendChild(box);

          var submitAnswer = function (mode) {
            var text = ta.value.trim();
            if (!text || busy) return;
            busy = true;
            quote.disabled = true;
            reply.disabled = true;
            note.textContent = t('ask.posting', 'Posting…');
            postAnswer(item, text, mode).then(function (result) {
              busy = false;
              if (result && result.ok) {
                item.answer = text;
                if (result.url) item.answerUrl = result.url;
                setStatus(t('ask.posted', 'Posted on X'), 'ok');
                if (cfg('listEndpoint')) loadFeed();
                else { persistLocalItem(item); renderFeed(); }
              } else {
                quote.disabled = false;
                reply.disabled = false;
                note.textContent = (result && result.reason) || t('ask.error', 'Couldn’t send that. Try again, or ask me on X.');
              }
            }).catch(function () {
              busy = false;
              quote.disabled = false;
              reply.disabled = false;
              note.textContent = t('ask.error', 'Couldn’t send that. Try again, or ask me on X.');
            });
          };
          quote.addEventListener('click', function () { submitAnswer('quote'); });
          reply.addEventListener('click', function () { submitAnswer('reply'); });
        }

        feedEl.appendChild(li);
      });

      renderOwner();
    }

    function b64url(buf) {
      var bytes = new Uint8Array(buf), s = '';
      for (var i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function randomStr(n) {
      var arr = new Uint8Array(n);
      crypto.getRandomValues(arr);
      var s = '';
      for (var i = 0; i < arr.length; i += 1) s += ('0' + arr[i].toString(16)).slice(-2);
      return s;
    }

    async function startOAuth() {
      var id = cfg('xClientId');
      if (!id) return;
      if (!window.crypto || !window.crypto.subtle) {
        setStatus(t('ask.error', 'Couldn’t send that. Try again, or ask me on X.'), 'err');
        return;
      }
      var redirect = cfg('xRedirectUri', location.origin + location.pathname);
      var verifier = randomStr(48);
      var state = randomStr(12);
      var digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      try { sessionStorage.setItem(oauthKey, JSON.stringify({ verifier: verifier, state: state, redirect: redirect })); } catch (e) {}
      var params = new URLSearchParams({
        response_type: 'code',
        client_id: id,
        redirect_uri: redirect,
        scope: 'tweet.read tweet.write users.read offline.access',
        state: state,
        code_challenge: b64url(digest),
        code_challenge_method: 'S256'
      });
      location.href = 'https://x.com/i/oauth2/authorize?' + params.toString();
    }

    async function finishOAuth() {
      var qs = new URLSearchParams(location.search);
      var code = qs.get('code');
      var state = qs.get('state');
      if (!code || !state) return;
      var saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(oauthKey) || 'null'); } catch (e) {}
      try { sessionStorage.removeItem(oauthKey); } catch (e) {}
      try {
        qs.delete('code');
        qs.delete('state');
        history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs.toString() : '') + location.hash);
      } catch (e) {}
      if (!saved || saved.state !== state) {
        openPanel(true, true, true);
        setStatus(t('ask.error', 'Couldn’t send that. Try again, or ask me on X.'), 'err');
        return;
      }
      var id = cfg('xClientId');
      if (!id) return;
      try {
        var body = new URLSearchParams({
          grant_type: 'authorization_code',
          code: code,
          redirect_uri: saved.redirect || cfg('xRedirectUri', location.origin + location.pathname),
          code_verifier: saved.verifier,
          client_id: id
        });
        var res = await fetch('https://api.x.com/2/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString()
        });
        if (!res.ok) throw new Error('token ' + res.status);
        var data = await res.json();
        if (!data.access_token) throw new Error('no token');
        var me = null;
        try {
          var r = await fetch('https://api.x.com/2/users/me', { headers: { Authorization: 'Bearer ' + data.access_token } });
          if (r.ok) { var j = await r.json(); me = j && j.data; }
        } catch (e) {}
        var handle = (me && me.username) || cfg('ownerHandle', 'ziadassahi');
        saveToken({ access_token: data.access_token, refresh_token: data.refresh_token || '', handle: handle, id: (me && me.id) || '' });
        openPanel(true, true, true);
        await loadFeed();
        setStatus(t('ask.connected', 'Connected as') + ' @' + handle, 'ok');
      } catch (err) {
        openPanel(true, true, true);
        setStatus(t('ask.error', 'Couldn’t send that. Try again, or ask me on X.'), 'err');
      }
    }

    function setBusy(on) {
      busy = on;
      [].slice.call(document.querySelectorAll('#v8-ask .v8-ask__send, #v8-askbar-form .v8-askbar__send')).forEach(function (b) {
        if (b) b.disabled = on;
      });
    }

    async function submitQuestion(raw) {
      var question = String(raw || '').trim();
      if (!question || busy) return;
      setBusy(true);
      var endpoint = cfg('askEndpoint');
      setStatus(t('ask.sending', 'Sending…'), '');

      if (endpoint) {
        try {
          var res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'omit',
            body: JSON.stringify({ question: question, lang: lang(), page: location.href.split('#')[0] })
          });
          var data = null;
          try { data = await res.json(); } catch (e) {}
          if (!res.ok) throw new Error('http ' + res.status);
          setBusy(false);
          if (input) input.value = '';
          if (barInput) barInput.value = '';
          syncCount();
          var item = (data && (data.item || (data.question && typeof data.question === 'object' ? data.question : null))) || {};
          if (!item.question) item = { id: (data && data.id) || makeId(), question: question, status: 'pending', createdAt: Date.now(), lang: lang() };
          if (!cfg('listEndpoint')) {
            persistLocalItem(item);
            items = readLocal();
            renderFeed();
          }
          setStatus(t('ask.sent', 'Question sent. It will show up here once answered.'), 'ok');
          openPanel(true, true, true);
          if (cfg('listEndpoint')) loadFeed();
        } catch (err) {
          setBusy(false);
          renderFeed();
          setStatus(t('ask.error', 'Couldn’t send that. Try again, or ask me on X.'), 'err');
          openPanel(true, true, true);
        }
        return;
      }

      /* no endpoint configured yet: compose the question on X so it is not lost */
      var url = intentUrl(question);
      var localItem = { id: makeId(), question: question, status: 'x', createdAt: Date.now(), lang: lang() };
      var list = readLocal();
      list.unshift(localItem);
      writeLocal(list);
      items = list;
      if (input) input.value = '';
      if (barInput) barInput.value = '';
      syncCount();
      setBusy(false);
      renderFeed();
      setStatus(t('ask.xOpened', 'Opened X compose in a new tab — send it from there and I’ll see it.'), 'ok');
      openPanel(true, true, true);
      if (xlink) { xlink.href = url; xlink.hidden = false; }
      try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {}
    }

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        submitQuestion(input ? input.value : '');
      });
    }
    if (barForm) {
      barForm.addEventListener('submit', function (e) {
        e.preventDefault();
        submitQuestion(barInput ? barInput.value : '');
      });
    }
    if (input) input.addEventListener('input', syncCount);
    toggles.forEach(function (b) {
      b.addEventListener('click', function () { openPanel(true, false, false); });
    });
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        openPanel(false, true);
        if (toggles[0]) toggles[0].focus();
      });
    }
    dialog.addEventListener('cancel', function () {
      dialog.classList.remove('is-open');
      toggles.forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    });
    dialog.addEventListener('close', function () {
      dialog.classList.remove('is-open');
      toggles.forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) openPanel(false, true);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) {
        openPanel(false, true);
        if (toggles[0]) toggles[0].focus();
      }
    });

    var lastLang = lang();
    new MutationObserver(function () {
      if (lang() === lastLang) return;
      lastLang = lang();
      setStatus('', '');
      if (xlink && !cfg('askEndpoint')) { xlink.href = intentUrl(''); xlink.hidden = false; }
      renderFeed();
    }).observe(rootEl, { attributes: true, attributeFilter: ['lang'] });

    var logoEl = dialog.querySelector('.v8-ask__logo');
    if (logoEl) {
      var logoClicks = 0, logoTimer = 0;
      logoEl.addEventListener('click', function () {
        logoClicks += 1;
        clearTimeout(logoTimer);
        logoTimer = setTimeout(function () { logoClicks = 0; }, 900);
        if (logoClicks >= 3) {
          logoClicks = 0;
          var pw = window.prompt(t('ask.ownerPwPrompt', 'Owner password'));
          if (pw) { try { sessionStorage.setItem('v8-ask-admin', pw); } catch (e) {} renderOwner(); renderFeed(); }
        }
      });
    }
    syncCount();
    syncBarUrl();
    if (new URLSearchParams(location.search).has('code') && new URLSearchParams(location.search).has('state')) finishOAuth();
    loadFeed();
  })();

  /* =====================================================================
     5e. ABOUT INDEX — sticky mini-nav pills that jump between the long
         About sections and track the one on screen.
     ===================================================================== */
  (function aboutIndex() {
    var nav = document.querySelector('.v8-aboutidx');
    var panel = document.getElementById('panel-about');
    if (!nav || !panel) return;
    var links = Array.prototype.slice.call(nav.querySelectorAll('[data-aboutidx]'));
    var content = panel.querySelector('.panel__content');
    function activate(id) {
      links.forEach(function (a) { a.classList.toggle('is-on', a.getAttribute('data-aboutidx') === id); });
    }
    links.forEach(function (a) {
      a.addEventListener('click', function (e) {
        var t = document.getElementById(a.getAttribute('data-aboutidx'));
        if (!t) return;
        e.preventDefault();
        activate(a.getAttribute('data-aboutidx'));
        try { t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } catch (err) { t.scrollIntoView(); }
      });
    });
    if (window.IntersectionObserver && content) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) activate(en.target.id); });
      }, { root: content, rootMargin: '-35% 0px -55% 0px', threshold: 0 });
      links.forEach(function (a) {
        var t = document.getElementById(a.getAttribute('data-aboutidx'));
        if (t) io.observe(t);
      });
    }
  })();

  /* =====================================================================
     6. TV INTRO — the base fx-intro (the transparent stage with the real
        tools) is switched back on. We only add a gentle pointer parallax
        and live cursor vars while it is on screen; timing + skip remain in
        site.js initIntro, so there is one intro and one exit.
     ===================================================================== */
  (function tvIntro() {
    var intro = document.getElementById('fx-intro');
    if (!intro) return;
    var tx = 0, ty = 0, raf = 0;

    function paint() {
      raf = 0;
      intro.style.setProperty('--tvx', tx.toFixed(3));
      intro.style.setProperty('--tvy', ty.toFixed(3));
    }
    function onMove(event) {
      if (!root.classList.contains('fx-boot')) return;
      tx = (event.clientX / window.innerWidth - 0.5) * 2;
      ty = (event.clientY / window.innerHeight - 0.5) * 2;
      if (!raf) raf = window.requestAnimationFrame(paint);
    }
    function reset() {
      tx = 0; ty = 0;
      if (!raf) raf = window.requestAnimationFrame(paint);
    }
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('blur', reset);
    document.addEventListener('mouseleave', reset, { passive: true });
  })();

  /* mobile Home chip in the hero nav bar: scroll home instead of touching the hash */
  (function () {
    var home = document.querySelector('[data-mob-home]');
    if (!home) return;
    home.addEventListener('click', function (e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    });
  })();
})();
