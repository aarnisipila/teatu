/*
 * Kamerasuunnittelija – kameravalvontajärjestelmän suunnittelu pohjakuvan päälle.
 * HTML5 Canvas -sovellus, joka toimii Android WebView -kuoressa (ja tavallisessa selaimessa).
 */
'use strict';

(function () {
  // ======================================================================
  // Vakiot
  // ======================================================================
  const DEG = Math.PI / 180;
  const DEFAULT_PPM = 10;          // oletusmittakaava (px/m), kun mittakaavaa ei ole asetettu
  const APP_ID = 'Kamerasuunnittelija';
  const FILE_VERSION = 1;
  const MAX_BG_SIDE = 4096;        // suurin taustakuvan sivu pikseleinä
  const TAP_SLOP = 9;              // napautuksen sallittu liike (px)
  const HIT_PX = 22;               // osumatoleranssi näytöllä (px)
  const ROT_HANDLE_PX = 58;        // kiertokahvan etäisyys kamerasta (px)
  const MIN_ZOOM = 0.02;
  const MAX_ZOOM = 40;
  const HISTORY_LIMIT = 60;

  const CAMERA_TYPES = {
    bullet:   { label: 'Bullet',          short: 'B',   hfov: 90,  power: 6,  range: 30 },
    dome:     { label: 'Dome',            short: 'D',   hfov: 105, power: 5,  range: 20 },
    ptz:      { label: 'PTZ',             short: 'P',   hfov: 60,  power: 25, range: 100 },
    panorama: { label: 'Panoraama 360°',  short: '360', hfov: 360, power: 12, range: 15 },
    thermal:  { label: 'Lämpökamera',     short: 'T',   hfov: 50,  power: 10, range: 80 }
  };
  const TYPE_ORDER = ['bullet', 'dome', 'ptz', 'panorama', 'thermal'];

  const RESOLUTIONS = [
    { id: '720p',    label: '720p (1 MP)',            h: 1280 },
    { id: '1080p',   label: '1080p (2 MP)',           h: 1920 },
    { id: '4MP',     label: '4 MP (2560×1440)',       h: 2560 },
    { id: '5MP',     label: '5 MP (2880×1620)',       h: 2880 },
    { id: '6MP',     label: '6 MP (3072×2048)',       h: 3072 },
    { id: '4K',      label: '4K / 8 MP (3840×2160)',  h: 3840 },
    { id: '12MP',    label: '12 MP (4000×3000)',      h: 4000 },
    { id: '384x288', label: 'Lämpö 384×288',          h: 384 },
    { id: '640x512', label: 'Lämpö 640×512',          h: 640 }
  ];

  const COLORS = ['#3b82f6', '#22c55e', '#eab308', '#f97316', '#ef4444',
                  '#a855f7', '#ec4899', '#14b8a6', '#06b6d4', '#f5f5f5'];

  const NVR_TYPES = {
    nvr:    { label: 'NVR (tallennin)',     short: 'NVR', prefix: 'NVR' },
    switch: { label: 'PoE-kytkin',          short: 'SW',  prefix: 'SW' },
    nvrpoe: { label: 'NVR + PoE-kytkin',    short: 'NVR', prefix: 'NVR' }
  };

  const CABLE_COLOR = '#f59e0b';
  const WALL_COLOR = '#e2e8f0';
  const MEASURE_COLOR = '#67e8f9';
  const SCALE_COLOR = '#facc15';

  const TOOL_HINTS = {
    select:  'Napauta kohdetta valitaksesi. Vedä laitetta siirtääksesi. Kahdella sormella zoomaus ja siirto.',
    camera:  'Napauta kartalta kameran paikka.',
    nvr:     'Napauta kartalta NVR:n / PoE-kytkimen paikka.',
    wall:    'Napauta esteviivan pisteet. Napauta aloituspistettä sulkeaksesi muodon.',
    cable:   'Aloita napauttamalla kameraa tai NVR:ää, lisää taitepisteet ja päätä laitteeseen.',
    measure: 'Napauta kaksi pistettä mitataksesi etäisyyden.',
    scale:   'Napauta kaksi pistettä, joiden todellinen etäisyys tunnetaan.'
  };

  const bridge = (typeof window.AndroidBridge !== 'undefined' && window.AndroidBridge) ? window.AndroidBridge : null;

  // ======================================================================
  // DOM
  // ======================================================================
  const $ = (sel) => document.querySelector(sel);
  const canvas = $('#map');
  const ctx = canvas.getContext('2d');
  const stage = $('#stage');
  const sheet = $('#sheet');
  const sheetBody = $('#sheetBody');
  const sheetTitle = $('#sheetTitle');
  const hintBox = $('#hint');
  const hintText = $('#hintText');
  const hintActions = $('#hintActions');
  const toastEl = $('#toast');
  const modalBackdrop = $('#modalBackdrop');
  const modalTitle = $('#modalTitle');
  const modalBody = $('#modalBody');
  const modalButtons = $('#modalButtons');
  const emptyState = $('#emptyState');
  const fileImage = $('#fileImage');
  const fileProject = $('#fileProject');

  // ======================================================================
  // Tila
  // ======================================================================
  let project = newProject();
  let bgData = null;           // { dataUrl, w, h, name }
  let bgImage = null;          // HTMLImageElement
  const view = { zoom: 1, ox: 0, oy: 0 };
  let cw = 0, ch = 0, dpr = 1; // piirtoalueen koko CSS-pikseleinä
  let tool = 'select';
  let selection = null;        // { kind: 'camera'|'nvr'|'wall'|'cable'|'measure', id }
  let draft = null;            // { kind, points: [], fromId }
  let scaleDraft = null;       // { p1, p2 }
  let history = [];
  let historyIndex = -1;
  let wallsVersion = 0;
  let renderQueued = false;
  let autosaveTimer = null;
  let emptyDismissed = false;
  const fovCache = new Map();

  function newProject() {
    return {
      app: APP_ID,
      version: FILE_VERSION,
      name: 'Uusi suunnitelma',
      created: new Date().toISOString(),
      world: { w: 2000, h: 1400 },
      scale: { pxPerM: null, p1: null, p2: null, meters: null },
      settings: { obstacles: true, cableExtraPct: 15, showLabels: true, showDetect: true },
      cameras: [],
      nvrs: [],
      walls: [],
      cables: [],
      measures: [],
      counters: { camera: 0, nvr: 0, sw: 0 }
    };
  }

  // ======================================================================
  // Apufunktiot
  // ======================================================================
  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function num(v, fallback) {
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  }

  function fmt(v, d) {
    if (!Number.isFinite(v)) return '–';
    const digits = d === undefined ? 1 : d;
    const s = v.toFixed(digits);
    const parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return parts.join(',');
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function normDeg(a) {
    let r = a % 360;
    if (r < 0) r += 360;
    return r;
  }

  function hexToRgba(hex, a) {
    let h = String(hex || '#3b82f6').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    if (!Number.isFinite(n)) return 'rgba(59,130,246,' + a + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function ppm() {
    const p = project.scale && project.scale.pxPerM;
    return p && p > 0 ? p : DEFAULT_PPM;
  }

  function scaleIsSet() {
    return !!(project.scale && project.scale.pxPerM > 0);
  }

  function polyLength(pts) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
    return L;
  }

  function distToSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return dist(p, a);
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    t = clamp(t, 0, 1);
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function toWorld(sx, sy) {
    return { x: (sx - view.ox) / view.zoom, y: (sy - view.oy) / view.zoom };
  }

  function toScreen(v, p) {
    return { x: p.x * v.zoom + v.ox, y: p.y * v.zoom + v.oy };
  }

  function dateStamp() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function safeFileName(s) {
    const clean = String(s || 'suunnitelma').trim()
      .replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').slice(0, 60);
    return clean || 'suunnitelma';
  }

  function findCamera(id) { return project.cameras.find((c) => c.id === id) || null; }
  function findNvr(id) { return project.nvrs.find((n) => n.id === id) || null; }
  function findDevice(id) { return findCamera(id) || findNvr(id); }

  function deviceName(id) {
    const d = findDevice(id);
    return d ? d.name : '–';
  }

  function getSelected() {
    if (!selection) return null;
    const list = {
      camera: project.cameras, nvr: project.nvrs, wall: project.walls,
      cable: project.cables, measure: project.measures
    }[selection.kind];
    return list ? (list.find((o) => o.id === selection.id) || null) : null;
  }

  // ======================================================================
  // Kaapelit ja laskenta
  // ======================================================================
  function cablePoints(cb) {
    const pts = cb.points.map((p) => ({ x: p.x, y: p.y }));
    if (cb.fromId) {
      const d = findDevice(cb.fromId);
      if (d && pts.length) pts[0] = { x: d.x, y: d.y };
    }
    if (cb.toId) {
      const d = findDevice(cb.toId);
      if (d && pts.length) pts[pts.length - 1] = { x: d.x, y: d.y };
    }
    return pts;
  }

  function cableExtra(cb) {
    return (cb.extraPct === null || cb.extraPct === undefined || !Number.isFinite(cb.extraPct))
      ? project.settings.cableExtraPct : cb.extraPct;
  }

  function cableRawM(cb) { return polyLength(cablePoints(cb)) / ppm(); }
  function cableTotalM(cb) { return cableRawM(cb) * (1 + cableExtra(cb) / 100); }

  function syncCableEnds() {
    project.cables.forEach((cb) => {
      const pts = cablePoints(cb);
      cb.points = pts;
    });
  }

  function cablesOf(deviceId) {
    return project.cables.filter((cb) => cb.fromId === deviceId || cb.toId === deviceId);
  }

  function connectedNvrOfCamera(camId) {
    for (const cb of cablesOf(camId)) {
      const other = cb.fromId === camId ? cb.toId : cb.fromId;
      const n = other ? findNvr(other) : null;
      if (n) return n;
    }
    return null;
  }

  function camerasOfNvr(nvrId) {
    const out = [];
    cablesOf(nvrId).forEach((cb) => {
      const other = cb.fromId === nvrId ? cb.toId : cb.fromId;
      const c = other ? findCamera(other) : null;
      if (c && out.indexOf(c) < 0) out.push(c);
    });
    return out;
  }

  function totals() {
    let cableRaw = 0, cableTotal = 0, power = 0;
    project.cables.forEach((cb) => { cableRaw += cableRawM(cb); cableTotal += cableTotalM(cb); });
    project.cameras.forEach((c) => { power += num(c.power, 0); });
    return { cameras: project.cameras.length, cableRaw, cableTotal, power, cables: project.cables.length };
  }

  function resolutionOf(id) {
    return RESOLUTIONS.find((r) => r.id === id) || RESOLUTIONS[1];
  }

  /** Pikselitiheys (px/m) etäisyydellä d metriä. */
  function pixelDensity(cam, d) {
    if (d <= 0) return Infinity;
    const h = resolutionOf(cam.resolution).h;
    const f = clamp(cam.hfov, 1, 360) * DEG;
    if (cam.hfov >= 180) return h / (f * d);
    return h / (2 * d * Math.tan(f / 2));
  }

  function doriClass(pd) {
    if (pd >= 250) return { label: 'Yksilöinti (I)', cls: 'good' };
    if (pd >= 125) return { label: 'Tunnistaminen (R)', cls: 'good' };
    if (pd >= 62.5) return { label: 'Tarkkailu (O)', cls: 'warn' };
    if (pd >= 25) return { label: 'Havaitseminen (D)', cls: 'warn' };
    return { label: 'Alle havaitsemisrajan', cls: 'bad' };
  }

  // ======================================================================
  // 2D raycasting (näkökenttä esteiden kanssa)
  // ======================================================================
  function wallSegments() {
    const segs = [];
    project.walls.forEach((w) => {
      const p = w.points;
      for (let i = 1; i < p.length; i++) segs.push([p[i - 1], p[i]]);
      if (w.closed && p.length > 2) segs.push([p[p.length - 1], p[0]]);
    });
    return segs;
  }

  function castRay(cx, cy, dx, dy, maxD, segs) {
    let best = maxD;
    for (let i = 0; i < segs.length; i++) {
      const a = segs[i][0], b = segs[i][1];
      const sx = b.x - a.x, sy = b.y - a.y;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) < 1e-12) continue;
      const qx = a.x - cx, qy = a.y - cy;
      const t = (qx * sy - qy * sx) / denom;
      const u = (qx * dy - qy * dx) / denom;
      if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    return best;
  }

  function computeFov(cam, segsAll, p) {
    const R = Math.max(0.01, num(cam.range, 10)) * p;
    const full = cam.hfov >= 359.5;
    const dir = (normDeg(cam.angle) - 90) * DEG;
    const half = clamp(cam.hfov, 1, 360) / 2 * DEG;
    const start = full ? dir : dir - half;
    const end = full ? dir + 2 * Math.PI : dir + half;
    const c = { x: cam.x, y: cam.y };

    const segs = project.settings.obstacles
      ? segsAll.filter((s) => distToSegment(c, s[0], s[1]) <= R)
      : [];

    const angles = [];
    const span = end - start;
    const steps = Math.max(8, Math.ceil(span / (0.75 * DEG)));
    for (let i = 0; i <= steps; i++) angles.push(start + span * i / steps);

    if (segs.length) {
      const eps = 0.00035;
      const seen = new Set();
      segs.forEach((s) => {
        [s[0], s[1]].forEach((pt) => {
          const key = pt.x + ',' + pt.y;
          if (seen.has(key)) return;
          seen.add(key);
          if (dist(pt, c) > R) return;
          const base = Math.atan2(pt.y - c.y, pt.x - c.x);
          [base - eps, base, base + eps].forEach((a0) => {
            let a = a0;
            while (a < start) a += 2 * Math.PI;
            while (a > start + 2 * Math.PI) a -= 2 * Math.PI;
            if (a >= start && a <= end) angles.push(a);
          });
        });
      });
      angles.sort((x, y) => x - y);
    }

    const outer = [];
    const inner = [];
    const Rdet = R * clamp(num(cam.detectPct, 50), 0, 100) / 100;
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const dx = Math.cos(a), dy = Math.sin(a);
      const d = segs.length ? castRay(c.x, c.y, dx, dy, R, segs) : R;
      outer.push({ x: c.x + dx * d, y: c.y + dy * d });
      const di = Math.min(d, Rdet);
      inner.push({ x: c.x + dx * di, y: c.y + dy * di });
    }
    return { outer, inner, full, R, Rdet, blocked: segs.length > 0 };
  }

  function getFov(cam, segs, p) {
    const key = [cam.x, cam.y, cam.angle, cam.hfov, cam.range, cam.detectPct, p,
                 project.settings.obstacles ? 1 : 0, wallsVersion].join('|');
    const cached = fovCache.get(cam.id);
    if (cached && cached.key === key) return cached.fov;
    const fov = computeFov(cam, segs, p);
    fovCache.set(cam.id, { key, fov });
    return fov;
  }

  // ======================================================================
  // Piirtäminen
  // ======================================================================
  function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      render();
    });
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    const oldW = cw, oldH = ch;
    cw = Math.max(1, rect.width);
    ch = Math.max(1, rect.height);
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    if (oldW > 0 && oldH > 0) {
      view.ox += (cw - oldW) / 2;
      view.oy += (ch - oldH) / 2;
    }
    requestRender();
  }

  function render() {
    drawScene(ctx, view, cw, ch, dpr, { export: false });
  }

  function setWorldTransform(c, v, base) {
    c.setTransform(base * v.zoom, 0, 0, base * v.zoom, base * v.ox, base * v.oy);
  }

  function setScreenTransform(c, base) {
    c.setTransform(base, 0, 0, base, 0, 0);
  }

  function niceStep(target) {
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    for (const s of steps) if (s >= target) return s;
    return steps[steps.length - 1];
  }

  function drawScene(c, v, W0, H0, base, opts) {
    // u = käyttöliittymäelementtien skaala (vientikuvassa suurempi)
    const u = opts.uiScale || 1;
    const k = u / v.zoom;
    const W = W0 / u, H = H0 / u;
    const sv = { zoom: v.zoom / u, ox: v.ox / u, oy: v.oy / u };
    const p = ppm();
    const segs = wallSegments();
    const selCam = selection && selection.kind === 'camera' ? selection.id : null;

    setScreenTransform(c, base);
    c.clearRect(0, 0, W0, H0);
    c.fillStyle = opts.export ? '#0f141a' : '#0b1015';
    c.fillRect(0, 0, W0, H0);

    // --- Maailmakoordinaatit ---
    setWorldTransform(c, v, base);

    if (bgImage && bgData) {
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(bgImage, 0, 0, bgData.w, bgData.h);
    } else {
      const w = project.world.w, h = project.world.h;
      c.fillStyle = '#121a23';
      c.fillRect(0, 0, w, h);
      const stepM = niceStep(28 / (p * v.zoom));
      const step = stepM * p;
      c.beginPath();
      for (let x = 0; x <= w + 0.001; x += step) { c.moveTo(x, 0); c.lineTo(x, h); }
      for (let y = 0; y <= h + 0.001; y += step) { c.moveTo(0, y); c.lineTo(w, y); }
      c.strokeStyle = 'rgba(148,163,184,0.10)';
      c.lineWidth = k;
      c.stroke();
      c.strokeStyle = 'rgba(148,163,184,0.35)';
      c.lineWidth = 1.5 * k;
      c.strokeRect(0, 0, w, h);
    }

    // Näkökentät
    project.cameras.forEach((cam) => {
      const fov = getFov(cam, segs, p);
      const col = cam.color || COLORS[0];
      const isSel = cam.id === selCam;

      // Ihanteellinen sektori katkoviivana valitulle kameralle, kun esteet leikkaavat
      if (isSel && fov.blocked) {
        c.beginPath();
        if (fov.full) {
          c.arc(cam.x, cam.y, fov.R, 0, Math.PI * 2);
        } else {
          const dir = (normDeg(cam.angle) - 90) * DEG;
          const half = cam.hfov / 2 * DEG;
          c.moveTo(cam.x, cam.y);
          c.arc(cam.x, cam.y, fov.R, dir - half, dir + half);
          c.closePath();
        }
        c.setLineDash([6 * k, 6 * k]);
        c.strokeStyle = hexToRgba(col, 0.45);
        c.lineWidth = 1.2 * k;
        c.stroke();
        c.setLineDash([]);
      }

      // PTZ: koko kääntöalueen kantama
      if (cam.type === 'ptz') {
        c.beginPath();
        c.arc(cam.x, cam.y, fov.R, 0, Math.PI * 2);
        c.setLineDash([3 * k, 7 * k]);
        c.strokeStyle = hexToRgba(col, 0.5);
        c.lineWidth = 1.2 * k;
        c.stroke();
        c.setLineDash([]);
      }

      // Ulompi vyöhyke (kantama)
      polyPath(c, fov.outer, fov.full, cam);
      c.fillStyle = hexToRgba(col, isSel ? 0.24 : 0.15);
      c.fill();
      c.strokeStyle = hexToRgba(col, isSel ? 0.95 : 0.7);
      c.lineWidth = (isSel ? 2 : 1.3) * k;
      if (cam.type === 'thermal') c.setLineDash([8 * k, 4 * k]);
      c.stroke();
      c.setLineDash([]);

      // Tunnistusvyöhyke
      if (project.settings.showDetect && cam.detectPct > 0 && cam.detectPct < 100) {
        polyPath(c, fov.inner, fov.full, cam);
        c.fillStyle = hexToRgba(col, isSel ? 0.26 : 0.18);
        c.fill();
        c.setLineDash([4 * k, 4 * k]);
        c.strokeStyle = hexToRgba(col, 0.75);
        c.lineWidth = k;
        c.stroke();
        c.setLineDash([]);
      }

      // Suuntanuoli
      if (!fov.full || cam.type === 'ptz') {
        const dir = (normDeg(cam.angle) - 90) * DEG;
        const L = Math.max(fov.R * 0.3, 26 * k);
        const ex = cam.x + Math.cos(dir) * L, ey = cam.y + Math.sin(dir) * L;
        c.beginPath();
        c.moveTo(cam.x, cam.y);
        c.lineTo(ex, ey);
        c.strokeStyle = hexToRgba(col, 0.95);
        c.lineWidth = 2.2 * k;
        c.stroke();
        const ah = 9 * k;
        c.beginPath();
        c.moveTo(ex, ey);
        c.lineTo(ex - Math.cos(dir - 0.45) * ah, ey - Math.sin(dir - 0.45) * ah);
        c.lineTo(ex - Math.cos(dir + 0.45) * ah, ey - Math.sin(dir + 0.45) * ah);
        c.closePath();
        c.fillStyle = hexToRgba(col, 0.95);
        c.fill();
      }
    });

    // Esteet / seinät
    project.walls.forEach((w) => {
      if (w.points.length < 2) return;
      const isSel = selection && selection.kind === 'wall' && selection.id === w.id;
      c.beginPath();
      c.moveTo(w.points[0].x, w.points[0].y);
      for (let i = 1; i < w.points.length; i++) c.lineTo(w.points[i].x, w.points[i].y);
      if (w.closed) c.closePath();
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(0,0,0,0.65)';
      c.lineWidth = 7 * k;
      c.stroke();
      c.strokeStyle = isSel ? '#93c5fd' : (project.settings.obstacles ? WALL_COLOR : 'rgba(226,232,240,0.45)');
      c.lineWidth = 4 * k;
      if (!project.settings.obstacles) c.setLineDash([8 * k, 6 * k]);
      c.stroke();
      c.setLineDash([]);
    });

    // Kaapelit
    project.cables.forEach((cb) => {
      const pts = cablePoints(cb);
      if (pts.length < 2) return;
      const isSel = selection && selection.kind === 'cable' && selection.id === cb.id;
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(0,0,0,0.55)';
      c.lineWidth = 6 * k;
      c.stroke();
      c.strokeStyle = isSel ? '#fde68a' : CABLE_COLOR;
      c.lineWidth = 3 * k;
      c.stroke();
    });

    // Mittaukset
    project.measures.forEach((m) => {
      const isSel = selection && selection.kind === 'measure' && selection.id === m.id;
      drawMeasureLine(c, m.p1, m.p2, isSel ? '#cffafe' : MEASURE_COLOR, k);
    });

    // Mittakaavaviiva (mittakaavatyökalussa)
    if (!opts.export && tool === 'scale') {
      const sp1 = scaleDraft ? scaleDraft.p1 : project.scale.p1;
      const sp2 = scaleDraft ? scaleDraft.p2 : project.scale.p2;
      if (sp1 && sp2) drawMeasureLine(c, sp1, sp2, SCALE_COLOR, k);
    }

    // Keskeneräinen piirto
    if (!opts.export && draft && draft.points.length) {
      const pts = draft.points;
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
      c.setLineDash([7 * k, 5 * k]);
      c.strokeStyle = draft.kind === 'cable' ? CABLE_COLOR : (draft.kind === 'wall' ? '#93c5fd' : MEASURE_COLOR);
      c.lineWidth = 3 * k;
      c.stroke();
      c.setLineDash([]);
    }

    // --- Näyttökoordinaatit ---
    setScreenTransform(c, base * u);
    const labels = [];

    // Kaapelien pituustarrat
    if (project.settings.showLabels) {
      project.cables.forEach((cb) => {
        const pts = cablePoints(cb);
        if (pts.length < 2) return;
        const mid = polylineMidpoint(pts);
        const s = toScreen(sv, mid);
        labels.push({ x: s.x, y: s.y, text: fmt(cableTotalM(cb), 1) + ' m', color: '#111827', bg: CABLE_COLOR });
      });
    }

    // Mittausten tarrat
    project.measures.forEach((m) => {
      const s = toScreen(sv, { x: (m.p1.x + m.p2.x) / 2, y: (m.p1.y + m.p2.y) / 2 });
      labels.push({ x: s.x, y: s.y - 14, text: fmt(dist(m.p1, m.p2) / p, 2) + ' m', color: '#083344', bg: MEASURE_COLOR });
    });

    if (!opts.export && tool === 'scale') {
      const sp1 = scaleDraft ? scaleDraft.p1 : project.scale.p1;
      const sp2 = scaleDraft ? scaleDraft.p2 : project.scale.p2;
      if (sp1) drawVertex(c, toScreen(sv, sp1), SCALE_COLOR);
      if (sp2) drawVertex(c, toScreen(sv, sp2), SCALE_COLOR);
      if (sp1 && sp2 && !scaleDraft && project.scale.meters) {
        const s = toScreen(sv, { x: (sp1.x + sp2.x) / 2, y: (sp1.y + sp2.y) / 2 });
        labels.push({ x: s.x, y: s.y - 14, text: 'Mittakaava: ' + fmt(project.scale.meters, 2) + ' m', color: '#1c1917', bg: SCALE_COLOR });
      }
    }

    // NVR:t
    project.nvrs.forEach((n) => {
      const s = toScreen(sv, n);
      const isSel = selection && selection.kind === 'nvr' && selection.id === n.id;
      const r = 14;
      if (isSel) {
        c.beginPath();
        roundRect(c, s.x - r - 5, s.y - r - 5, (r + 5) * 2, (r + 5) * 2, 8);
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2;
        c.stroke();
      }
      c.beginPath();
      roundRect(c, s.x - r, s.y - r, r * 2, r * 2, 6);
      c.fillStyle = '#0f172a';
      c.fill();
      c.strokeStyle = n.type === 'switch' ? '#a3e635' : '#38bdf8';
      c.lineWidth = 2.5;
      c.stroke();
      c.fillStyle = n.type === 'switch' ? '#d9f99d' : '#bae6fd';
      c.font = '700 10px system-ui, Roboto, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(NVR_TYPES[n.type] ? NVR_TYPES[n.type].short : 'NVR', s.x, s.y + 0.5);
      if (project.settings.showLabels) {
        labels.push({ x: s.x, y: s.y + r + 13, text: n.name, color: '#e2e8f0', bg: 'rgba(15,23,42,0.85)' });
      }
    });

    // Kamerat
    project.cameras.forEach((cam) => {
      const s = toScreen(sv, cam);
      const isSel = cam.id === selCam;
      const col = cam.color || COLORS[0];
      const r = 13;
      if (isSel) {
        c.beginPath();
        c.arc(s.x, s.y, r + 6, 0, Math.PI * 2);
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2;
        c.stroke();
      }
      c.beginPath();
      c.arc(s.x, s.y, r, 0, Math.PI * 2);
      c.fillStyle = '#0f172a';
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 3;
      c.stroke();
      const t = CAMERA_TYPES[cam.type] || CAMERA_TYPES.bullet;
      c.fillStyle = '#f8fafc';
      c.font = (t.short.length > 2 ? '700 8.5px' : '700 11px') + ' system-ui, Roboto, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(t.short, s.x, s.y + 0.5);
      if (project.settings.showLabels) {
        labels.push({ x: s.x, y: s.y + r + 13, text: cam.name, color: '#f8fafc', bg: hexToRgba(col, 0.85), dark: isLight(col) });
      }
    });

    // Valinnan kahvat
    if (!opts.export) {
      const sel = getSelected();
      if (sel && selection.kind === 'camera') {
        const s = toScreen(sv, sel);
        const dir = (normDeg(sel.angle) - 90) * DEG;
        const hx = s.x + Math.cos(dir) * ROT_HANDLE_PX, hy = s.y + Math.sin(dir) * ROT_HANDLE_PX;
        c.beginPath();
        c.moveTo(s.x + Math.cos(dir) * 19, s.y + Math.sin(dir) * 19);
        c.lineTo(hx, hy);
        c.strokeStyle = 'rgba(255,255,255,0.8)';
        c.lineWidth = 1.5;
        c.stroke();
        c.beginPath();
        c.arc(hx, hy, 11, 0, Math.PI * 2);
        c.fillStyle = '#ffffff';
        c.fill();
        c.strokeStyle = sel.color;
        c.lineWidth = 3;
        c.stroke();
        // kiertosymboli
        c.beginPath();
        c.arc(hx, hy, 5, -Math.PI * 0.9, Math.PI * 0.4);
        c.strokeStyle = '#0f172a';
        c.lineWidth = 1.6;
        c.stroke();

        const Rs = sel.range * p * sv.zoom;
        if (Rs > ROT_HANDLE_PX + 34) {
          const rx = s.x + Math.cos(dir) * Rs, ry = s.y + Math.sin(dir) * Rs;
          c.beginPath();
          c.moveTo(rx, ry - 10);
          c.lineTo(rx + 10, ry);
          c.lineTo(rx, ry + 10);
          c.lineTo(rx - 10, ry);
          c.closePath();
          c.fillStyle = sel.color;
          c.fill();
          c.strokeStyle = '#ffffff';
          c.lineWidth = 2;
          c.stroke();
          labels.push({ x: rx, y: ry - 22, text: fmt(sel.range, 1) + ' m', color: '#f8fafc', bg: 'rgba(15,23,42,0.85)' });
        }
      }
      if (sel && (selection.kind === 'wall' || selection.kind === 'cable')) {
        const pts = selection.kind === 'cable' ? cablePoints(sel) : sel.points;
        pts.forEach((pt, i) => {
          const locked = selection.kind === 'cable' &&
            ((i === 0 && sel.fromId) || (i === pts.length - 1 && sel.toId));
          if (!locked) drawVertex(c, toScreen(sv, pt), selection.kind === 'cable' ? CABLE_COLOR : '#93c5fd');
        });
      }
      if (sel && selection.kind === 'measure') {
        drawVertex(c, toScreen(sv, sel.p1), MEASURE_COLOR);
        drawVertex(c, toScreen(sv, sel.p2), MEASURE_COLOR);
      }
      if (draft && draft.points.length) {
        draft.points.forEach((pt, i) => drawVertex(c, toScreen(sv, pt), i === 0 ? '#ffffff' : '#93c5fd'));
        const L = polyLength(draft.points) / p;
        const last = toScreen(sv, draft.points[draft.points.length - 1]);
        if (draft.points.length > 1) {
          labels.push({ x: last.x, y: last.y - 22, text: fmt(L, 2) + ' m', color: '#0f172a', bg: '#e2e8f0' });
        }
      }
    }

    labels.forEach((l) => drawLabel(c, l));

    // Mittakaavapalkki
    drawScaleBar(c, sv, W, H, opts);
  }

  function isLight(hex) {
    const h = String(hex).replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (r * 299 + g * 587 + b * 114) / 1000 > 170;
  }

  function polyPath(c, pts, full, cam) {
    c.beginPath();
    if (!pts.length) return;
    if (full) {
      c.moveTo(pts[0].x, pts[0].y);
    } else {
      c.moveTo(cam.x, cam.y);
      c.lineTo(pts[0].x, pts[0].y);
    }
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.closePath();
  }

  function polylineMidpoint(pts) {
    const total = polyLength(pts);
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const seg = dist(pts[i - 1], pts[i]);
      if (acc + seg >= total / 2) {
        const t = seg > 0 ? (total / 2 - acc) / seg : 0;
        return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
      }
      acc += seg;
    }
    return pts[0];
  }

  function drawMeasureLine(c, a, b, color, k) {
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.lineWidth = 5 * k;
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 2.2 * k;
    c.setLineDash([10 * k, 5 * k]);
    c.stroke();
    c.setLineDash([]);
    const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
    const t = 8 * k;
    [a, b].forEach((pt) => {
      c.beginPath();
      c.moveTo(pt.x + Math.cos(ang) * t, pt.y + Math.sin(ang) * t);
      c.lineTo(pt.x - Math.cos(ang) * t, pt.y - Math.sin(ang) * t);
      c.strokeStyle = color;
      c.lineWidth = 2.2 * k;
      c.stroke();
    });
  }

  function drawVertex(c, s, color) {
    c.beginPath();
    c.arc(s.x, s.y, 8, 0, Math.PI * 2);
    c.fillStyle = '#0f172a';
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 2.5;
    c.stroke();
    c.beginPath();
    c.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }

  function roundRect(c, x, y, w, h, r) {
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function drawLabel(c, l) {
    c.font = '600 11.5px system-ui, Roboto, sans-serif';
    const w = c.measureText(l.text).width + 12;
    const h = 19;
    c.beginPath();
    roundRect(c, l.x - w / 2, l.y - h / 2, w, h, 6);
    c.fillStyle = l.bg;
    c.fill();
    c.fillStyle = l.dark ? '#0f172a' : l.color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(l.text, l.x, l.y + 0.5);
  }

  function drawScaleBar(c, v, W, H, opts) {
    const p = ppm();
    const pxPerMScreen = p * v.zoom;
    const meters = niceStep(110 / pxPerMScreen);
    const len = meters * pxPerMScreen;
    const x = 14, y = H - (opts.export ? 20 : 22);
    c.beginPath();
    roundRect(c, x - 8, y - 26, Math.max(len, 120) + 16, 38, 8);
    c.fillStyle = 'rgba(15,23,42,0.82)';
    c.fill();
    c.beginPath();
    c.moveTo(x, y - 5);
    c.lineTo(x, y);
    c.lineTo(x + len, y);
    c.lineTo(x + len, y - 5);
    c.strokeStyle = scaleIsSet() ? '#f8fafc' : '#fbbf24';
    c.lineWidth = 2;
    c.stroke();
    c.font = '600 11.5px system-ui, Roboto, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillStyle = scaleIsSet() ? '#f8fafc' : '#fbbf24';
    const txt = (meters >= 1 ? fmt(meters, 0) : fmt(meters, 1)) + ' m' + (scaleIsSet() ? '' : ' (oletus)');
    c.fillText(txt, x, y - 10);
  }

  // ======================================================================
  // Osumantunnistus
  // ======================================================================
  function hitTest(sx, sy) {
    const w = toWorld(sx, sy);
    const sp = { x: sx, y: sy };
    const tolW = HIT_PX / view.zoom;
    const sel = getSelected();

    // Valinnan kahvat
    if (sel && selection.kind === 'camera') {
      const s = toScreen(view, sel);
      const dir = (normDeg(sel.angle) - 90) * DEG;
      const h = { x: s.x + Math.cos(dir) * ROT_HANDLE_PX, y: s.y + Math.sin(dir) * ROT_HANDLE_PX };
      if (dist(sp, h) <= HIT_PX) return { kind: 'rotate', obj: sel };
      const Rs = sel.range * ppm() * view.zoom;
      if (Rs > ROT_HANDLE_PX + 34) {
        const rh = { x: s.x + Math.cos(dir) * Rs, y: s.y + Math.sin(dir) * Rs };
        if (dist(sp, rh) <= HIT_PX) return { kind: 'rangeHandle', obj: sel };
      }
    }
    if (sel && (selection.kind === 'wall' || selection.kind === 'cable')) {
      const pts = selection.kind === 'cable' ? cablePoints(sel) : sel.points;
      for (let i = pts.length - 1; i >= 0; i--) {
        const locked = selection.kind === 'cable' &&
          ((i === 0 && sel.fromId) || (i === pts.length - 1 && sel.toId));
        if (locked) continue;
        if (dist(sp, toScreen(view, pts[i])) <= HIT_PX) return { kind: 'vertex', obj: sel, index: i, owner: selection.kind };
      }
    }
    if (sel && selection.kind === 'measure') {
      if (dist(sp, toScreen(view, sel.p2)) <= HIT_PX) return { kind: 'mvertex', obj: sel, key: 'p2' };
      if (dist(sp, toScreen(view, sel.p1)) <= HIT_PX) return { kind: 'mvertex', obj: sel, key: 'p1' };
    }

    // Laitteet
    for (let i = project.cameras.length - 1; i >= 0; i--) {
      const cam = project.cameras[i];
      if (dist(sp, toScreen(view, cam)) <= HIT_PX) return { kind: 'camera', obj: cam };
    }
    for (let i = project.nvrs.length - 1; i >= 0; i--) {
      const n = project.nvrs[i];
      if (dist(sp, toScreen(view, n)) <= HIT_PX) return { kind: 'nvr', obj: n };
    }

    // Viivat
    for (let i = project.measures.length - 1; i >= 0; i--) {
      const m = project.measures[i];
      if (distToSegment(w, m.p1, m.p2) <= tolW) return { kind: 'measure', obj: m };
    }
    for (let i = project.cables.length - 1; i >= 0; i--) {
      const cb = project.cables[i];
      const pts = cablePoints(cb);
      for (let j = 1; j < pts.length; j++) {
        if (distToSegment(w, pts[j - 1], pts[j]) <= tolW) return { kind: 'cable', obj: cb };
      }
    }
    for (let i = project.walls.length - 1; i >= 0; i--) {
      const wl = project.walls[i];
      const pts = wl.points;
      for (let j = 1; j < pts.length; j++) {
        if (distToSegment(w, pts[j - 1], pts[j]) <= tolW) return { kind: 'wall', obj: wl };
      }
      if (wl.closed && pts.length > 2 && distToSegment(w, pts[pts.length - 1], pts[0]) <= tolW) {
        return { kind: 'wall', obj: wl };
      }
    }
    return null;
  }

  function hitDevice(sx, sy) {
    const sp = { x: sx, y: sy };
    for (let i = project.cameras.length - 1; i >= 0; i--) {
      if (dist(sp, toScreen(view, project.cameras[i])) <= HIT_PX) return project.cameras[i];
    }
    for (let i = project.nvrs.length - 1; i >= 0; i--) {
      if (dist(sp, toScreen(view, project.nvrs[i])) <= HIT_PX) return project.nvrs[i];
    }
    return null;
  }

  function snapToWallVertex(sx, sy) {
    const sp = { x: sx, y: sy };
    let best = null, bestD = 16;
    project.walls.forEach((w) => {
      w.points.forEach((pt) => {
        const d = dist(sp, toScreen(view, pt));
        if (d < bestD) { bestD = d; best = { x: pt.x, y: pt.y }; }
      });
    });
    return best;
  }

  // ======================================================================
  // Kosketus / osoitin
  // ======================================================================
  const pointers = new Map();
  let gesture = null;

  function localPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ohitetaan */ }
    pointers.set(e.pointerId, localPos(e));
    if (pointers.size === 1) {
      const p = localPos(e);
      gesture = { type: 'pending', start: p, last: p, hit: hitTest(p.x, p.y), moved: false };
    } else if (pointers.size === 2) {
      if (gesture && gesture.type === 'drag') finishDrag();
      const pts = Array.from(pointers.values());
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      gesture = {
        type: 'pinch',
        d0: Math.max(1, dist(pts[0], pts[1])),
        z0: view.zoom,
        worldMid: toWorld(mid.x, mid.y)
      };
    }
    e.preventDefault();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = localPos(e);
    pointers.set(e.pointerId, p);
    if (!gesture) return;

    if (gesture.type === 'pinch' && pointers.size >= 2) {
      const pts = Array.from(pointers.values());
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const d = Math.max(1, dist(pts[0], pts[1]));
      view.zoom = clamp(gesture.z0 * d / gesture.d0, MIN_ZOOM, MAX_ZOOM);
      view.ox = mid.x - gesture.worldMid.x * view.zoom;
      view.oy = mid.y - gesture.worldMid.y * view.zoom;
      requestRender();
      return;
    }

    if (gesture.type === 'pending') {
      if (dist(p, gesture.start) > TAP_SLOP) {
        gesture.moved = true;
        beginDragOrPan(gesture);
      } else {
        return;
      }
    }

    if (gesture.type === 'pan') {
      view.ox += p.x - gesture.last.x;
      view.oy += p.y - gesture.last.y;
      gesture.last = p;
      requestRender();
    } else if (gesture.type === 'drag') {
      updateDrag(p);
      gesture.last = p;
    }
  });

  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!gesture) return;
    if (gesture.type === 'pinch') {
      if (pointers.size === 0) gesture = null;
      else gesture = { type: 'idle' };
      return;
    }
    if (pointers.size > 0) return;
    if (gesture.type === 'pending' && !gesture.moved && e.type !== 'pointercancel') {
      handleTap(gesture.start, gesture.hit);
    } else if (gesture.type === 'drag') {
      finishDrag();
    }
    gesture = null;
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = localPos(e);
    const factor = Math.exp(-e.deltaY * 0.0015);
    zoomAt(p.x, p.y, factor);
  }, { passive: false });

  function zoomAt(sx, sy, factor) {
    const w = toWorld(sx, sy);
    view.zoom = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    view.ox = sx - w.x * view.zoom;
    view.oy = sy - w.y * view.zoom;
    requestRender();
  }

  function beginDragOrPan(g) {
    const hit = g.hit;
    const draggable = tool === 'select' && hit && ['rotate', 'rangeHandle', 'vertex', 'mvertex', 'camera', 'nvr'].indexOf(hit.kind) >= 0;
    if (!draggable) {
      g.type = 'pan';
      return;
    }
    g.type = 'drag';
    if (hit.kind === 'camera' || hit.kind === 'nvr') {
      select(hit.kind, hit.obj.id, false);
      const w = toWorld(g.start.x, g.start.y);
      g.offset = { x: hit.obj.x - w.x, y: hit.obj.y - w.y };
    }
  }

  function updateDrag(p) {
    const hit = gesture.hit;
    const w = toWorld(p.x, p.y);
    if (hit.kind === 'camera' || hit.kind === 'nvr') {
      hit.obj.x = w.x + gesture.offset.x;
      hit.obj.y = w.y + gesture.offset.y;
    } else if (hit.kind === 'rotate') {
      const a = Math.atan2(w.y - hit.obj.y, w.x - hit.obj.x) / DEG + 90;
      hit.obj.angle = Math.round(normDeg(a));
    } else if (hit.kind === 'rangeHandle') {
      const a = Math.atan2(w.y - hit.obj.y, w.x - hit.obj.x) / DEG + 90;
      hit.obj.angle = Math.round(normDeg(a));
      const r = dist(w, hit.obj) / ppm();
      hit.obj.range = Math.round(clamp(r, 1, 500) * 2) / 2;
    } else if (hit.kind === 'vertex') {
      let pt = { x: w.x, y: w.y };
      if (hit.owner === 'cable') {
        hit.obj.points = cablePoints(hit.obj);
      } else {
        const snap = snapToWallVertexExcept(p.x, p.y, hit.obj, hit.index);
        if (snap) pt = snap;
        wallsVersion++;
      }
      hit.obj.points[hit.index] = pt;
    } else if (hit.kind === 'mvertex') {
      hit.obj[hit.key] = { x: w.x, y: w.y };
    }
    updatePanelLive();
    requestRender();
  }

  function snapToWallVertexExcept(sx, sy, wall, index) {
    const sp = { x: sx, y: sy };
    let best = null, bestD = 14;
    project.walls.forEach((w) => {
      w.points.forEach((pt, i) => {
        if (w === wall && i === index) return;
        const d = dist(sp, toScreen(view, pt));
        if (d < bestD) { bestD = d; best = { x: pt.x, y: pt.y }; }
      });
    });
    return best;
  }

  function finishDrag() {
    commit();
    refreshPanel();
  }

  // ======================================================================
  // Napautukset työkaluittain
  // ======================================================================
  function handleTap(sp, hit) {
    const w = toWorld(sp.x, sp.y);
    switch (tool) {
      case 'select':
        if (hit && ['camera', 'nvr', 'wall', 'cable', 'measure'].indexOf(hit.kind) >= 0) {
          select(hit.kind, hit.obj.id, true);
        } else if (hit && ['rotate', 'rangeHandle', 'vertex', 'mvertex'].indexOf(hit.kind) >= 0) {
          // kahvan napautus – ei toimintoa
        } else {
          clearSelection();
        }
        break;
      case 'camera':
        addCamera(w);
        break;
      case 'nvr':
        addNvr(w);
        break;
      case 'wall':
        tapWall(sp, w);
        break;
      case 'cable':
        tapCable(sp, w);
        break;
      case 'measure':
        tapMeasure(w);
        break;
      case 'scale':
        tapScale(w);
        break;
      default:
        break;
    }
    requestRender();
  }

  function addCamera(w) {
    project.counters.camera = (project.counters.camera || 0) + 1;
    const n = project.counters.camera;
    const t = CAMERA_TYPES.bullet;
    const cam = {
      id: uid('cam'),
      name: 'CAM-' + pad2(n),
      type: 'bullet',
      x: w.x,
      y: w.y,
      angle: 0,
      hfov: t.hfov,
      range: t.range,
      detectPct: 50,
      resolution: '4MP',
      power: t.power,
      color: COLORS[(n - 1) % COLORS.length]
    };
    project.cameras.push(cam);
    commit();
    setTool('select');
    select('camera', cam.id, true);
    toast(cam.name + ' lisätty. Säädä suuntaa kahvasta tai paneelista.');
  }

  function addNvr(w) {
    const isFirstNvr = project.nvrs.length === 0;
    const type = isFirstNvr ? 'nvr' : 'switch';
    const key = type === 'switch' ? 'sw' : 'nvr';
    project.counters[key] = (project.counters[key] || 0) + 1;
    const n = {
      id: uid('nvr'),
      name: NVR_TYPES[type].prefix + '-' + pad2(project.counters[key]),
      type,
      x: w.x,
      y: w.y,
      ports: type === 'switch' ? 8 : 16,
      poeBudget: type === 'nvr' ? 0 : 120
    };
    project.nvrs.push(n);
    commit();
    setTool('select');
    select('nvr', n.id, true);
  }

  function tapWall(sp, w) {
    if (!draft || draft.kind !== 'wall') draft = { kind: 'wall', points: [] };
    const pts = draft.points;
    if (pts.length >= 3 && dist(sp, toScreen(view, pts[0])) <= HIT_PX) {
      finishDraft(true);
      return;
    }
    const snap = snapToWallVertex(sp.x, sp.y);
    pts.push(snap || { x: w.x, y: w.y });
    updateHint();
  }

  function tapCable(sp, w) {
    const dev = hitDevice(sp.x, sp.y);
    if (!draft || draft.kind !== 'cable') {
      draft = { kind: 'cable', points: [], fromId: null };
    }
    if (draft.points.length === 0) {
      if (dev) {
        draft.fromId = dev.id;
        draft.points.push({ x: dev.x, y: dev.y });
      } else {
        draft.points.push({ x: w.x, y: w.y });
      }
      updateHint();
      return;
    }
    if (dev && dev.id !== draft.fromId) {
      draft.points.push({ x: dev.x, y: dev.y });
      draft.toId = dev.id;
      finishDraft(false);
      return;
    }
    if (dev && dev.id === draft.fromId) {
      toast('Valitse eri laite kaapelin loppupääksi.');
      return;
    }
    draft.points.push({ x: w.x, y: w.y });
    updateHint();
  }

  function tapMeasure(w) {
    if (!draft || draft.kind !== 'measure') draft = { kind: 'measure', points: [] };
    draft.points.push({ x: w.x, y: w.y });
    if (draft.points.length >= 2) {
      const m = { id: uid('mea'), p1: draft.points[0], p2: draft.points[1] };
      project.measures.push(m);
      draft = null;
      commit();
      toast('Etäisyys: ' + fmt(dist(m.p1, m.p2) / ppm(), 2) + ' m' + (scaleIsSet() ? '' : ' (oletusmittakaava)'));
    }
    updateHint();
  }

  function tapScale(w) {
    if (!scaleDraft || scaleDraft.p2) scaleDraft = { p1: { x: w.x, y: w.y }, p2: null };
    else scaleDraft.p2 = { x: w.x, y: w.y };
    updateHint();
    requestRender();
    if (scaleDraft.p2) {
      const pxLen = dist(scaleDraft.p1, scaleDraft.p2);
      if (pxLen < 2) {
        toast('Pisteet ovat liian lähellä toisiaan.', true);
        scaleDraft = null;
        updateHint();
        return;
      }
      promptNumber('Aseta mittakaava',
        'Pisteiden välinen etäisyys kuvassa on ' + fmt(pxLen, 1) + ' px. Syötä todellinen etäisyys metreinä:',
        project.scale.meters || '', 'm').then((m) => {
        if (m !== null && m > 0) {
          project.scale = { pxPerM: pxLen / m, p1: scaleDraft.p1, p2: scaleDraft.p2, meters: m };
          commit();
          toast('Mittakaava asetettu: ' + fmt(pxLen / m, 2) + ' px/m');
          scaleDraft = null;
          setTool('select');
        } else {
          scaleDraft = null;
          updateHint();
        }
        requestRender();
      });
    }
  }

  function finishDraft(closeShape) {
    if (!draft) return;
    if (draft.kind === 'wall') {
      if (draft.points.length >= 2) {
        const wall = { id: uid('wall'), points: draft.points.slice(), closed: !!closeShape && draft.points.length >= 3 };
        project.walls.push(wall);
        wallsVersion++;
        draft = null;
        commit();
        toast('Este lisätty (' + fmt(polyLength(wall.points) / ppm(), 1) + ' m).');
      } else {
        toast('Esteessä on oltava vähintään kaksi pistettä.', true);
        return;
      }
    } else if (draft.kind === 'cable') {
      if (draft.points.length >= 2) {
        const cb = {
          id: uid('cab'),
          points: draft.points.slice(),
          fromId: draft.fromId || null,
          toId: draft.toId || null,
          extraPct: null
        };
        project.cables.push(cb);
        draft = null;
        commit();
        toast('Kaapeli lisätty: ' + fmt(cableTotalM(cb), 1) + ' m (sis. vara ' + fmt(cableExtra(cb), 0) + ' %).');
      } else {
        toast('Kaapelissa on oltava vähintään kaksi pistettä.', true);
        return;
      }
    } else {
      draft = null;
    }
    updateHint();
    requestRender();
  }

  // ======================================================================
  // Työkalut, valinta ja vihjeet
  // ======================================================================
  function setTool(t) {
    if (draft && draft.kind !== t) {
      if (draft.points.length >= 2 && (draft.kind === 'wall' || draft.kind === 'cable')) {
        finishDraft(false);
      } else {
        draft = null;
      }
    }
    if (t !== 'scale') scaleDraft = null;
    tool = t;
    document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    if (t !== 'select') {
      clearSelection();
      hideEmpty();
    }
    if (t === 'scale' && !scaleIsSet()) {
      toast('Vinkki: valitse kaksi kaukana toisistaan olevaa pistettä, esim. tontin rajan päät.');
    }
    updateHint();
    requestRender();
  }

  function updateHint() {
    let text = TOOL_HINTS[tool] || '';
    let showActions = false;
    if (draft && draft.points.length) {
      const L = polyLength(draft.points) / ppm();
      if (draft.kind === 'wall') {
        text = 'Este: ' + draft.points.length + ' pistettä, ' + fmt(L, 1) + ' m. Napauta lisää pisteitä.';
        showActions = true;
      } else if (draft.kind === 'cable') {
        text = 'Kaapeli' + (draft.fromId ? ' laitteesta ' + esc(deviceName(draft.fromId)) : '') + ': ' +
          fmt(L, 1) + ' m. Napauta laitetta lopettaaksesi.';
        showActions = true;
      } else if (draft.kind === 'measure') {
        text = 'Napauta toinen piste.';
      }
    }
    if (tool === 'scale' && scaleDraft && !scaleDraft.p2) text = 'Napauta toinen piste.';
    if (tool === 'scale' && !scaleDraft && scaleIsSet()) {
      text = 'Nykyinen mittakaava ' + fmt(project.scale.pxPerM, 2) + ' px/m. Napauta kaksi pistettä asettaaksesi uuden.';
    }
    const visible = tool !== 'select' || !!draft;
    hintBox.classList.toggle('hidden', !visible);
    stage.classList.toggle('hint-visible', visible);
    hintText.innerHTML = text;
    hintActions.classList.toggle('none', !showActions);
    updateUndoButtons();
  }

  function select(kind, id, openPanel) {
    selection = { kind, id };
    if (openPanel !== false) {
      sheet.classList.remove('collapsed');
    }
    refreshPanel();
    if (openPanel !== false) {
      setTimeout(() => ensureVisible(selectionAnchor(getSelected(), kind)), 30);
    }
    requestRender();
  }

  function clearSelection() {
    selection = null;
    closeSheet();
    requestRender();
  }

  // ======================================================================
  // Historia (kumoa / tee uudelleen) ja automaattitallennus
  // ======================================================================
  function snapshot() {
    syncCableEnds();
    return JSON.stringify(project);
  }

  function commit() {
    const snap = snapshot();
    if (historyIndex >= 0 && history[historyIndex] === snap) {
      afterChange();
      return;
    }
    history = history.slice(0, historyIndex + 1);
    history.push(snap);
    if (history.length > HISTORY_LIMIT) history.shift();
    historyIndex = history.length - 1;
    afterChange();
  }

  function resetHistory() {
    history = [snapshot()];
    historyIndex = 0;
    updateUndoButtons();
  }

  function restoreSnapshot(json) {
    project = sanitizeProject(JSON.parse(json));
    if (bgData) project.world = { w: bgData.w, h: bgData.h };
    wallsVersion++;
    fovCache.clear();
    if (selection && !getSelected()) {
      selection = null;
      closeSheet();
    }
    refreshPanel();
    afterChange();
  }

  function undo() {
    if (draft && draft.points.length) {
      draft.points.pop();
      if (!draft.points.length) draft = null;
      updateHint();
      requestRender();
      return;
    }
    if (historyIndex > 0) {
      historyIndex--;
      restoreSnapshot(history[historyIndex]);
      toast('Kumottu');
    }
  }

  function redo() {
    if (historyIndex < history.length - 1) {
      historyIndex++;
      restoreSnapshot(history[historyIndex]);
      toast('Tehty uudelleen');
    }
  }

  function updateUndoButtons() {
    $('#btnUndo').disabled = !(historyIndex > 0 || (draft && draft.points.length));
    $('#btnRedo').disabled = !(historyIndex < history.length - 1);
  }

  function afterChange() {
    wallsVersion++;
    updateStats();
    updateUndoButtons();
    updateObstacleButton();
    scheduleAutosave();
    requestRender();
  }

  function updateStats() {
    const t = totals();
    $('#projectTitle').textContent = project.name || 'Nimetön suunnitelma';
    $('#projectStats').textContent = t.cameras + ' kameraa · ' + fmt(t.cableTotal, 0) + ' m kaapelia · ' +
      fmt(t.power, 0) + ' W' + (scaleIsSet() ? '' : ' · mittakaava puuttuu');
  }

  function updateObstacleButton() {
    const b = $('#btnObstacles');
    b.classList.toggle('on', !!project.settings.obstacles);
    b.querySelector('.badge').textContent = project.settings.obstacles ? 'ON' : 'OFF';
  }

  const store = {
    write(key, value) {
      try {
        if (bridge && bridge.writeStore) return bridge.writeStore(key, value);
        localStorage.setItem('ks_' + key, value);
        return true;
      } catch (e) {
        return false;
      }
    },
    read(key) {
      try {
        if (bridge && bridge.readStore) return bridge.readStore(key) || '';
        return localStorage.getItem('ks_' + key) || '';
      } catch (e) {
        return '';
      }
    }
  };

  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(flushAutosave, 1200);
  }

  function flushAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    store.write('project', snapshot());
  }

  function saveBackgroundStore() {
    store.write('background', bgData ? JSON.stringify(bgData) : '');
  }

  window.flushAutosave = flushAutosave;

  // ======================================================================
  // Projektin validointi
  // ======================================================================
  function sanitizeProject(src) {
    const p = newProject();
    if (!src || typeof src !== 'object') return p;
    p.name = typeof src.name === 'string' && src.name.trim() ? src.name.slice(0, 120) : p.name;
    p.created = src.created || p.created;
    if (src.world && src.world.w > 0 && src.world.h > 0) p.world = { w: +src.world.w, h: +src.world.h };
    if (src.scale && num(src.scale.pxPerM, 0) > 0) {
      p.scale = {
        pxPerM: num(src.scale.pxPerM, null),
        p1: validPt(src.scale.p1),
        p2: validPt(src.scale.p2),
        meters: num(src.scale.meters, null)
      };
    }
    if (src.settings) {
      p.settings.obstacles = src.settings.obstacles !== false;
      p.settings.cableExtraPct = clamp(num(src.settings.cableExtraPct, 15), 0, 500);
      p.settings.showLabels = src.settings.showLabels !== false;
      p.settings.showDetect = src.settings.showDetect !== false;
    }
    (Array.isArray(src.cameras) ? src.cameras : []).forEach((c, i) => {
      if (!c || !Number.isFinite(+c.x) || !Number.isFinite(+c.y)) return;
      const type = CAMERA_TYPES[c.type] ? c.type : 'bullet';
      p.cameras.push({
        id: String(c.id || uid('cam')),
        name: String(c.name || ('CAM-' + pad2(i + 1))).slice(0, 40),
        type,
        x: +c.x,
        y: +c.y,
        angle: normDeg(num(c.angle, 0)),
        hfov: clamp(num(c.hfov, CAMERA_TYPES[type].hfov), 10, 360),
        range: clamp(num(c.range, CAMERA_TYPES[type].range), 1, 500),
        detectPct: clamp(num(c.detectPct, 50), 0, 100),
        resolution: RESOLUTIONS.some((r) => r.id === c.resolution) ? c.resolution : '4MP',
        power: clamp(num(c.power, CAMERA_TYPES[type].power), 0, 200),
        color: /^#[0-9a-fA-F]{3,6}$/.test(c.color || '') ? c.color : COLORS[i % COLORS.length]
      });
    });
    (Array.isArray(src.nvrs) ? src.nvrs : []).forEach((n, i) => {
      if (!n || !Number.isFinite(+n.x) || !Number.isFinite(+n.y)) return;
      const type = NVR_TYPES[n.type] ? n.type : 'nvr';
      p.nvrs.push({
        id: String(n.id || uid('nvr')),
        name: String(n.name || ('NVR-' + pad2(i + 1))).slice(0, 40),
        type,
        x: +n.x,
        y: +n.y,
        ports: clamp(Math.round(num(n.ports, 8)), 0, 512),
        poeBudget: clamp(num(n.poeBudget, 0), 0, 10000)
      });
    });
    (Array.isArray(src.walls) ? src.walls : []).forEach((w) => {
      const pts = (w && Array.isArray(w.points) ? w.points : []).map(validPt).filter(Boolean);
      if (pts.length >= 2) p.walls.push({ id: String(w.id || uid('wall')), points: pts, closed: !!w.closed });
    });
    (Array.isArray(src.cables) ? src.cables : []).forEach((cb) => {
      const pts = (cb && Array.isArray(cb.points) ? cb.points : []).map(validPt).filter(Boolean);
      if (pts.length < 2) return;
      const extra = cb.extraPct === null || cb.extraPct === undefined ? null : clamp(num(cb.extraPct, 15), 0, 500);
      p.cables.push({
        id: String(cb.id || uid('cab')),
        points: pts,
        fromId: cb.fromId ? String(cb.fromId) : null,
        toId: cb.toId ? String(cb.toId) : null,
        extraPct: extra
      });
    });
    (Array.isArray(src.measures) ? src.measures : []).forEach((m) => {
      const a = validPt(m && m.p1), b = validPt(m && m.p2);
      if (a && b) p.measures.push({ id: String(m.id || uid('mea')), p1: a, p2: b });
    });
    const ids = new Set(p.cameras.map((c) => c.id).concat(p.nvrs.map((n) => n.id)));
    p.cables.forEach((cb) => {
      if (cb.fromId && !ids.has(cb.fromId)) cb.fromId = null;
      if (cb.toId && !ids.has(cb.toId)) cb.toId = null;
    });
    const cnt = src.counters || {};
    p.counters = {
      camera: Math.max(num(cnt.camera, 0), p.cameras.length),
      nvr: Math.max(num(cnt.nvr, 0), p.nvrs.filter((n) => n.type !== 'switch').length),
      sw: Math.max(num(cnt.sw, 0), p.nvrs.filter((n) => n.type === 'switch').length)
    };
    return p;
  }

  function validPt(pt) {
    if (!pt || !Number.isFinite(+pt.x) || !Number.isFinite(+pt.y)) return null;
    return { x: +pt.x, y: +pt.y };
  }

  // ======================================================================
  // Ominaisuuspaneeli
  // ======================================================================
  function openSheet() {
    sheet.classList.add('open');
    stage.classList.add('sheet-open');
  }

  function closeSheet() {
    sheet.classList.remove('open');
    stage.classList.remove('sheet-open');
  }

  /** Siirtää näkymää niin, ettei valittu kohde jää paneelin alle. */
  function ensureVisible(pt) {
    if (!pt) return;
    const s = toScreen(view, pt);
    const wide = window.matchMedia && window.matchMedia('(min-width: 900px)').matches;
    let visW = cw, visH = ch;
    if (wide) visW = cw - 394;
    else visH = ch - Math.min(ch * 0.56, Math.max(sheet.offsetHeight, ch * 0.45));
    const margin = 60;
    if (s.y > visH - margin || s.y < margin) view.oy += visH / 2 - s.y;
    if (s.x > visW - margin || s.x < margin) view.ox += visW / 2 - s.x;
    requestRender();
  }

  function selectionAnchor(obj, kind) {
    if (!obj) return null;
    if (kind === 'camera' || kind === 'nvr') return obj;
    if (kind === 'measure') return { x: (obj.p1.x + obj.p2.x) / 2, y: (obj.p1.y + obj.p2.y) / 2 };
    if (kind === 'cable') return polylineMidpoint(cablePoints(obj));
    if (kind === 'wall') return polylineMidpoint(obj.points);
    return null;
  }

  function refreshPanel() {
    const obj = getSelected();
    if (!obj) {
      closeSheet();
      return;
    }
    const k = selection.kind;
    if (k === 'camera') buildCameraPanel(obj);
    else if (k === 'nvr') buildNvrPanel(obj);
    else if (k === 'wall') buildWallPanel(obj);
    else if (k === 'cable') buildCablePanel(obj);
    else if (k === 'measure') buildMeasurePanel(obj);
    openSheet();
  }

  function rangeField(label, key, value, min, max, step, unit) {
    return '<div class="fld"><div class="fld-label"><span>' + label + '</span></div>' +
      '<div class="range-row">' +
      '<input type="range" data-k="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '">' +
      '<input type="number" inputmode="decimal" data-k="' + key + '" data-num="1" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '">' +
      '<span class="unit">' + unit + '</span></div></div>';
  }

  function bindRangeFields(obj, onLive, limits) {
    sheetBody.querySelectorAll('input[data-k]').forEach((inp) => {
      const key = inp.dataset.k;
      const lim = limits[key];
      if (!lim) return;
      const apply = (fromInput, isFinal) => {
        let v = num(fromInput.value, NaN);
        if (!Number.isFinite(v)) {
          if (isFinal) fromInput.value = obj[key];
          return;
        }
        if (isFinal || fromInput.type === 'range') v = clamp(v, lim[0], lim[1]);
        else if (v < lim[0] || v > lim[1]) return;
        obj[key] = v;
        sheetBody.querySelectorAll('input[data-k="' + key + '"]').forEach((other) => {
          if (other !== fromInput || isFinal) other.value = v;
        });
        onLive();
      };
      inp.addEventListener('input', () => apply(inp, false));
      inp.addEventListener('change', () => { apply(inp, true); commit(); });
    });
  }

  function buildCameraPanel(cam) {
    sheetTitle.textContent = 'Kamera ' + cam.name;
    const typeOpts = TYPE_ORDER.map((t) =>
      '<option value="' + t + '"' + (cam.type === t ? ' selected' : '') + '>' + CAMERA_TYPES[t].label + '</option>').join('');
    const resOpts = RESOLUTIONS.map((r) =>
      '<option value="' + r.id + '"' + (cam.resolution === r.id ? ' selected' : '') + '>' + r.label + '</option>').join('');
    const sw = COLORS.map((c) =>
      '<button class="swatch' + (c.toLowerCase() === String(cam.color).toLowerCase() ? ' active' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="Väri ' + c + '"></button>').join('');

    sheetBody.innerHTML =
      '<div class="two-col">' +
        '<label class="fld"><span>Nimi / tunnus</span><input type="text" id="fName" maxlength="40" value="' + esc(cam.name) + '"></label>' +
        '<label class="fld"><span>Kameratyyppi</span><select id="fType">' + typeOpts + '</select></label>' +
      '</div>' +
      rangeField('Suunta (0° = ylös, myötäpäivään)', 'angle', Math.round(cam.angle), 0, 359, 1, '°') +
      rangeField('Vaakasuuntainen näkökulma (HFoV)', 'hfov', cam.hfov, 10, 360, 1, '°') +
      rangeField('Kantama / maksimietäisyys', 'range', cam.range, 1, 500, 0.5, 'm') +
      rangeField('Tunnistusvyöhyke (% kantamasta)', 'detectPct', cam.detectPct, 0, 100, 1, '%') +
      '<div class="two-col">' +
        '<label class="fld"><span>Resoluutio</span><select id="fRes">' + resOpts + '</select></label>' +
        '<label class="fld"><span>Tehonkulutus (W)</span><input type="number" inputmode="decimal" id="fPower" min="0" max="200" step="0.5" value="' + cam.power + '"></label>' +
      '</div>' +
      '<div class="fld"><div class="fld-label"><span>Näkökentän väri</span></div><div class="swatches">' + sw + '</div></div>' +
      '<div class="info-box" id="camInfo"></div>' +
      '<div class="btn-row">' +
        '<button class="btn" id="bDup">Monista</button>' +
        '<button class="btn danger" id="bDel">Poista kamera</button>' +
      '</div>';

    $('#fName').addEventListener('input', (e) => {
      cam.name = e.target.value.slice(0, 40) || 'CAM';
      sheetTitle.textContent = 'Kamera ' + cam.name;
      requestRender();
    });
    $('#fName').addEventListener('change', () => commit());
    $('#fType').addEventListener('change', (e) => {
      const t = CAMERA_TYPES[e.target.value] ? e.target.value : 'bullet';
      cam.type = t;
      cam.hfov = CAMERA_TYPES[t].hfov;
      cam.power = CAMERA_TYPES[t].power;
      if (t === 'thermal' && resolutionOf(cam.resolution).h > 1000) cam.resolution = '640x512';
      if (t !== 'thermal' && resolutionOf(cam.resolution).h < 1000) cam.resolution = '4MP';
      commit();
      buildCameraPanel(cam);
    });
    $('#fRes').addEventListener('change', (e) => { cam.resolution = e.target.value; commit(); updateCameraInfo(cam); });
    $('#fPower').addEventListener('input', (e) => {
      const v = num(e.target.value, NaN);
      if (Number.isFinite(v) && v >= 0) { cam.power = clamp(v, 0, 200); updateStats(); updateCameraInfo(cam); }
    });
    $('#fPower').addEventListener('change', (e) => {
      cam.power = clamp(num(e.target.value, cam.power), 0, 200);
      e.target.value = cam.power;
      commit();
    });
    sheetBody.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => {
      cam.color = b.dataset.color;
      sheetBody.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('active', x === b));
      commit();
    }));
    bindRangeFields(cam, () => { updateCameraInfo(cam); requestRender(); }, {
      angle: [0, 359], hfov: [10, 360], range: [1, 500], detectPct: [0, 100]
    });
    $('#bDup').addEventListener('click', () => duplicateCamera(cam));
    $('#bDel').addEventListener('click', () => deleteSelected());
    updateCameraInfo(cam);
  }

  function updateCameraInfo(cam) {
    const el = $('#camInfo');
    if (!el) return;
    const Rdet = cam.range * cam.detectPct / 100;
    const pdR = pixelDensity(cam, cam.range);
    const pdD = pixelDensity(cam, Rdet);
    const cR = doriClass(pdR), cD = doriClass(pdD);
    const nvr = connectedNvrOfCamera(cam.id);
    const cabs = cablesOf(cam.id);
    const cabLen = cabs.reduce((s, cb) => s + cableTotalM(cb), 0);
    el.innerHTML =
      '<div class="kv"><span>Kantama</span><b>' + fmt(cam.range, 1) + ' m</b></div>' +
      '<div class="kv"><span>Tunnistusvyöhyke</span><b>' + fmt(Rdet, 1) + ' m</b></div>' +
      '<div class="kv"><span>Pikselitiheys @ ' + fmt(Rdet, 0) + ' m</span><b class="' + cD.cls + '">' + (Number.isFinite(pdD) ? fmt(pdD, 0) + ' px/m · ' + cD.label : '–') + '</b></div>' +
      '<div class="kv"><span>Pikselitiheys @ ' + fmt(cam.range, 0) + ' m</span><b class="' + cR.cls + '">' + fmt(pdR, 0) + ' px/m · ' + cR.label + '</b></div>' +
      '<div class="kv"><span>Kytketty</span><b>' + (nvr ? esc(nvr.name) : (cabs.length ? 'kaapeli ilman NVR:ää' : '<span class="warn">ei kaapelia</span>')) + '</b></div>' +
      (cabs.length ? '<div class="kv"><span>Kaapeli</span><b>' + fmt(cabLen, 1) + ' m</b></div>' : '') +
      (scaleIsSet() ? '' : '<div class="warn" style="margin-top:6px">Mittakaavaa ei ole asetettu – käytetään oletusta ' + DEFAULT_PPM + ' px/m.</div>');
  }

  function duplicateCamera(cam) {
    project.counters.camera = (project.counters.camera || 0) + 1;
    const n = project.counters.camera;
    const copy = JSON.parse(JSON.stringify(cam));
    copy.id = uid('cam');
    copy.name = 'CAM-' + pad2(n);
    copy.x += 30 / view.zoom;
    copy.y += 30 / view.zoom;
    project.cameras.push(copy);
    commit();
    select('camera', copy.id, true);
    toast(copy.name + ' luotu.');
  }

  function buildNvrPanel(n) {
    sheetTitle.textContent = (NVR_TYPES[n.type] ? NVR_TYPES[n.type].short : 'NVR') + ' ' + n.name;
    const typeOpts = Object.keys(NVR_TYPES).map((t) =>
      '<option value="' + t + '"' + (n.type === t ? ' selected' : '') + '>' + NVR_TYPES[t].label + '</option>').join('');
    sheetBody.innerHTML =
      '<div class="two-col">' +
        '<label class="fld"><span>Nimi / tunnus</span><input type="text" id="fName" maxlength="40" value="' + esc(n.name) + '"></label>' +
        '<label class="fld"><span>Laitetyyppi</span><select id="fType">' + typeOpts + '</select></label>' +
      '</div>' +
      '<div class="two-col">' +
        '<label class="fld"><span>Portteja</span><input type="number" inputmode="numeric" id="fPorts" min="0" max="512" step="1" value="' + n.ports + '"></label>' +
        '<label class="fld"><span>PoE-budjetti (W, 0 = ei PoE)</span><input type="number" inputmode="decimal" id="fBudget" min="0" max="10000" step="1" value="' + n.poeBudget + '"></label>' +
      '</div>' +
      '<div class="info-box" id="nvrInfo"></div>' +
      '<div class="btn-row"><button class="btn danger" id="bDel">Poista laite</button></div>';

    $('#fName').addEventListener('input', (e) => {
      n.name = e.target.value.slice(0, 40) || 'NVR';
      sheetTitle.textContent = (NVR_TYPES[n.type] ? NVR_TYPES[n.type].short : 'NVR') + ' ' + n.name;
      requestRender();
    });
    $('#fName').addEventListener('change', () => commit());
    $('#fType').addEventListener('change', (e) => {
      n.type = NVR_TYPES[e.target.value] ? e.target.value : 'nvr';
      commit();
      buildNvrPanel(n);
    });
    $('#fPorts').addEventListener('change', (e) => {
      n.ports = clamp(Math.round(num(e.target.value, n.ports)), 0, 512);
      e.target.value = n.ports;
      commit();
      updateNvrInfo(n);
    });
    $('#fBudget').addEventListener('change', (e) => {
      n.poeBudget = clamp(num(e.target.value, n.poeBudget), 0, 10000);
      e.target.value = n.poeBudget;
      commit();
      updateNvrInfo(n);
    });
    $('#bDel').addEventListener('click', () => deleteSelected());
    updateNvrInfo(n);
  }

  function updateNvrInfo(n) {
    const el = $('#nvrInfo');
    if (!el) return;
    const cams = camerasOfNvr(n.id);
    const load = cams.reduce((s, c) => s + num(c.power, 0), 0);
    const cabs = cablesOf(n.id);
    const cabLen = cabs.reduce((s, cb) => s + cableTotalM(cb), 0);
    const portsOk = n.ports === 0 || cabs.length <= n.ports;
    const budgetOk = n.poeBudget === 0 || load <= n.poeBudget;
    el.innerHTML =
      '<div class="kv"><span>Kytketyt kamerat</span><b>' + cams.length + '</b></div>' +
      '<div class="kv"><span>Käytetyt portit</span><b class="' + (portsOk ? '' : 'bad') + '">' + cabs.length + (n.ports ? ' / ' + n.ports : '') + '</b></div>' +
      '<div class="kv"><span>Kameroiden PoE-kuorma</span><b class="' + (budgetOk ? '' : 'bad') + '">' + fmt(load, 1) + ' W' + (n.poeBudget ? ' / ' + fmt(n.poeBudget, 0) + ' W' : '') + '</b></div>' +
      '<div class="kv"><span>Kaapelit tähän laitteeseen</span><b>' + fmt(cabLen, 1) + ' m</b></div>' +
      (cams.length ? '<div style="margin-top:6px">' + cams.map((c) => '<span class="dot" style="background:' + c.color + '"></span>' + esc(c.name)).join(' &nbsp; ') + '</div>' : '') +
      (!budgetOk ? '<div class="bad" style="margin-top:6px">PoE-budjetti ylittyy!</div>' : '') +
      (!portsOk ? '<div class="bad" style="margin-top:6px">Portit eivät riitä!</div>' : '');
  }

  function buildWallPanel(w) {
    sheetTitle.textContent = 'Este / seinä';
    sheetBody.innerHTML =
      '<div class="info-box" id="wallInfo"></div>' +
      '<div class="switch-row"><span>Suljettu muoto (esim. rakennus)</span><button class="switch' + (w.closed ? ' on' : '') + '" id="sClosed" aria-label="Suljettu muoto"></button></div>' +
      '<p style="font-size:12.5px;color:var(--muted);margin:8px 0 0">Vedä pistekahvoja muokataksesi esteen muotoa.</p>' +
      '<div class="btn-row"><button class="btn danger" id="bDel">Poista este</button></div>';
    $('#sClosed').addEventListener('click', (e) => {
      if (w.points.length < 3) { toast('Sulkemiseen tarvitaan vähintään 3 pistettä.', true); return; }
      w.closed = !w.closed;
      e.currentTarget.classList.toggle('on', w.closed);
      wallsVersion++;
      commit();
      updateWallInfo(w);
    });
    $('#bDel').addEventListener('click', () => deleteSelected());
    updateWallInfo(w);
  }

  function updateWallInfo(w) {
    const el = $('#wallInfo');
    if (!el) return;
    const pts = w.closed ? w.points.concat([w.points[0]]) : w.points;
    el.innerHTML =
      '<div class="kv"><span>Pisteitä</span><b>' + w.points.length + '</b></div>' +
      '<div class="kv"><span>Pituus yhteensä</span><b>' + fmt(polyLength(pts) / ppm(), 1) + ' m</b></div>' +
      '<div class="kv"><span>Vaikutus näkökenttiin</span><b>' + (project.settings.obstacles ? 'päällä' : 'pois päältä') + '</b></div>';
  }

  function buildCablePanel(cb) {
    sheetTitle.textContent = 'Kaapelireitti';
    const isDefault = cb.extraPct === null || cb.extraPct === undefined;
    sheetBody.innerHTML =
      '<div class="info-box" id="cabInfo"></div>' +
      '<label class="fld"><span>Vara- / nousuvara (%) <button class="link-btn" id="bDefExtra">' + (isDefault ? 'oletus käytössä' : 'palauta oletus (' + fmt(project.settings.cableExtraPct, 0) + ' %)') + '</button></span>' +
      '<input type="number" inputmode="decimal" id="fExtra" min="0" max="500" step="1" value="' + cableExtra(cb) + '"></label>' +
      '<p style="font-size:12.5px;color:var(--muted);margin:0">Vedä taitepisteitä muokataksesi reittiä. Laitteisiin kytketyt päät seuraavat laitetta.</p>' +
      '<div class="btn-row"><button class="btn danger" id="bDel">Poista kaapeli</button></div>';
    $('#fExtra').addEventListener('input', (e) => {
      const v = num(e.target.value, NaN);
      if (Number.isFinite(v) && v >= 0 && v <= 500) { cb.extraPct = v; updateCableInfo(cb); requestRender(); }
    });
    $('#fExtra').addEventListener('change', (e) => {
      cb.extraPct = clamp(num(e.target.value, cableExtra(cb)), 0, 500);
      commit();
      buildCablePanel(cb);
    });
    $('#bDefExtra').addEventListener('click', (e) => {
      e.preventDefault();
      cb.extraPct = null;
      commit();
      buildCablePanel(cb);
    });
    $('#bDel').addEventListener('click', () => deleteSelected());
    updateCableInfo(cb);
  }

  function updateCableInfo(cb) {
    const el = $('#cabInfo');
    if (!el) return;
    el.innerHTML =
      '<div class="kv"><span>Alku</span><b>' + (cb.fromId ? esc(deviceName(cb.fromId)) : 'vapaa piste') + '</b></div>' +
      '<div class="kv"><span>Loppu</span><b>' + (cb.toId ? esc(deviceName(cb.toId)) : 'vapaa piste') + '</b></div>' +
      '<div class="kv"><span>Mitattu pituus</span><b>' + fmt(cableRawM(cb), 2) + ' m</b></div>' +
      '<div class="kv"><span>Vara</span><b>' + fmt(cableExtra(cb), 0) + ' %</b></div>' +
      '<div class="kv"><span>Pituus varalla</span><b>' + fmt(cableTotalM(cb), 1) + ' m</b></div>' +
      (scaleIsSet() ? '' : '<div class="warn" style="margin-top:6px">Mittakaava puuttuu – pituudet ovat arvioita.</div>');
  }

  function buildMeasurePanel(m) {
    sheetTitle.textContent = 'Mittaus';
    sheetBody.innerHTML =
      '<div class="info-box" id="meaInfo"></div>' +
      '<div class="btn-row"><button class="btn danger" id="bDel">Poista mittaus</button></div>';
    $('#bDel').addEventListener('click', () => deleteSelected());
    updateMeasureInfo(m);
  }

  function updateMeasureInfo(m) {
    const el = $('#meaInfo');
    if (!el) return;
    el.innerHTML =
      '<div class="kv"><span>Etäisyys</span><b>' + fmt(dist(m.p1, m.p2) / ppm(), 2) + ' m</b></div>' +
      '<div class="kv"><span>Kuvapikseleinä</span><b>' + fmt(dist(m.p1, m.p2), 1) + ' px</b></div>' +
      (scaleIsSet() ? '' : '<div class="warn" style="margin-top:6px">Mittakaava puuttuu – arvo perustuu oletukseen.</div>');
  }

  function updatePanelLive() {
    const obj = getSelected();
    if (!obj) return;
    if (selection.kind === 'camera') {
      const a = sheetBody.querySelectorAll('input[data-k="angle"]');
      a.forEach((i) => { i.value = Math.round(obj.angle); });
      const r = sheetBody.querySelectorAll('input[data-k="range"]');
      r.forEach((i) => { i.value = obj.range; });
      updateCameraInfo(obj);
    } else if (selection.kind === 'wall') updateWallInfo(obj);
    else if (selection.kind === 'cable') updateCableInfo(obj);
    else if (selection.kind === 'measure') updateMeasureInfo(obj);
    else if (selection.kind === 'nvr') updateNvrInfo(obj);
    updateStats();
  }

  function deleteSelected() {
    const obj = getSelected();
    if (!obj) return;
    const k = selection.kind;
    if (k === 'camera' || k === 'nvr') {
      project.cables.forEach((cb) => {
        const pts = cablePoints(cb);
        cb.points = pts;
        if (cb.fromId === obj.id) cb.fromId = null;
        if (cb.toId === obj.id) cb.toId = null;
      });
      if (k === 'camera') project.cameras = project.cameras.filter((c) => c !== obj);
      else project.nvrs = project.nvrs.filter((n) => n !== obj);
      fovCache.delete(obj.id);
    } else if (k === 'wall') {
      project.walls = project.walls.filter((w) => w !== obj);
      wallsVersion++;
    } else if (k === 'cable') {
      project.cables = project.cables.filter((c) => c !== obj);
    } else if (k === 'measure') {
      project.measures = project.measures.filter((m) => m !== obj);
    }
    selection = null;
    closeSheet();
    commit();
    toast('Poistettu. Voit perua toiminnon Kumoa-painikkeella.');
  }

  // ======================================================================
  // Modaalit ja ilmoitukset
  // ======================================================================
  let modalOnClose = null;

  function openModal(opts) {
    modalTitle.textContent = opts.title || '';
    modalBody.innerHTML = opts.html || '';
    modalButtons.innerHTML = '';
    (opts.buttons || [{ label: 'Sulje', cls: 'primary' }]).forEach((b) => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || '');
      el.textContent = b.label;
      el.addEventListener('click', () => {
        const keep = b.onClick ? b.onClick() === false : false;
        if (!keep) closeModal();
      });
      modalButtons.appendChild(el);
    });
    modalOnClose = opts.onClose || null;
    modalBackdrop.classList.remove('hidden');
    if (opts.onOpen) opts.onOpen();
  }

  function closeModal() {
    if (modalBackdrop.classList.contains('hidden')) return;
    modalBackdrop.classList.add('hidden');
    modalBody.innerHTML = '';
    const cb = modalOnClose;
    modalOnClose = null;
    if (cb) cb();
  }

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  function promptNumber(title, text, initial, unit) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      openModal({
        title,
        html: '<p>' + text + '</p><div class="range-row"><input type="number" inputmode="decimal" id="promptInput" step="any" min="0" value="' + esc(initial) + '" style="flex:1;width:auto;text-align:left"><span class="unit">' + esc(unit || '') + '</span></div>',
        buttons: [
          { label: 'Peruuta', onClick: () => finish(null) },
          {
            label: 'OK', cls: 'primary', onClick: () => {
              const v = num($('#promptInput').value, NaN);
              if (!Number.isFinite(v) || v <= 0) {
                toast('Syötä positiivinen luku.', true);
                return false;
              }
              finish(v);
              return true;
            }
          }
        ],
        onOpen: () => {
          const inp = $('#promptInput');
          setTimeout(() => { inp.focus(); inp.select(); }, 60);
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') modalButtons.lastChild.click();
          });
        },
        onClose: () => finish(null)
      });
    });
  }

  function promptText(title, text, initial) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      openModal({
        title,
        html: '<p>' + text + '</p><input type="text" id="promptText" maxlength="120" value="' + esc(initial) + '">',
        buttons: [
          { label: 'Peruuta', onClick: () => finish(null) },
          { label: 'OK', cls: 'primary', onClick: () => finish($('#promptText').value) }
        ],
        onOpen: () => {
          const inp = $('#promptText');
          setTimeout(() => { inp.focus(); inp.select(); }, 60);
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') modalButtons.lastChild.click();
          });
        },
        onClose: () => finish(null)
      });
    });
  }

  function confirmDialog(title, text, okLabel, danger) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      openModal({
        title,
        html: '<p>' + text + '</p>',
        buttons: [
          { label: 'Peruuta', onClick: () => finish(false) },
          { label: okLabel || 'OK', cls: danger ? 'danger' : 'primary', onClick: () => finish(true) }
        ],
        onClose: () => finish(false)
      });
    });
  }

  let toastTimer = null;
  function toast(msg, isError) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('error', !!isError);
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), isError ? 3800 : 2600);
  }

  // ======================================================================
  // Taustakuva
  // ======================================================================
  function pickImage() {
    fileImage.value = '';
    fileImage.click();
  }

  fileImage.addEventListener('change', () => {
    const f = fileImage.files && fileImage.files[0];
    if (!f) return;
    if (f.type && !/^image\/(png|jpe?g|webp)$/i.test(f.type)) {
      toast('Tuetut kuvamuodot: PNG, JPG ja WebP.', true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => loadBackgroundFromDataUrl(String(reader.result), f.name, f.type || 'image/png', true);
    reader.onerror = () => toast('Kuvan lukeminen epäonnistui.', true);
    reader.readAsDataURL(f);
  });

  function loadBackgroundFromDataUrl(dataUrl, name, mime, interactive) {
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) {
        toast('Kuvaa ei voitu avata.', true);
        return;
      }
      let finalUrl = dataUrl;
      let finalImg = img;
      const finalize = () => {
        const hadObjects = project.cameras.length + project.walls.length + project.cables.length + project.nvrs.length > 0;
        const sizeChanged = bgData && (bgData.w !== w || bgData.h !== h);
        bgData = { dataUrl: finalUrl, w, h, name: name || 'tausta' };
        bgImage = finalImg;
        project.world = { w, h };
        saveBackgroundStore();
        hideEmpty();
        if (interactive) {
          fitView();
          commit();
          if (hadObjects && (sizeChanged || !scaleIsSet())) {
            toast('Taustakuva vaihdettu. Tarkista mittakaava.');
          } else if (!scaleIsSet()) {
            toast('Taustakuva ladattu. Aseta seuraavaksi mittakaava.');
          } else {
            toast('Taustakuva ladattu.');
          }
        }
        requestRender();
      };
      if (Math.max(w, h) > MAX_BG_SIDE) {
        const s = MAX_BG_SIDE / Math.max(w, h);
        const nw = Math.round(w * s), nh = Math.round(h * s);
        const oc = document.createElement('canvas');
        oc.width = nw;
        oc.height = nh;
        const octx = oc.getContext('2d');
        octx.imageSmoothingEnabled = true;
        octx.imageSmoothingQuality = 'high';
        octx.drawImage(img, 0, 0, nw, nh);
        const outMime = /png/i.test(mime) ? 'image/png' : (/webp/i.test(mime) ? 'image/webp' : 'image/jpeg');
        finalUrl = oc.toDataURL(outMime, 0.92);
        w = nw;
        h = nh;
        const img2 = new Image();
        img2.onload = () => { finalImg = img2; finalize(); };
        img2.onerror = () => { toast('Kuvan pienentäminen epäonnistui.', true); };
        img2.src = finalUrl;
        if (interactive) toast('Suuri kuva pienennettiin kokoon ' + nw + '×' + nh + ' px.');
      } else {
        finalize();
      }
    };
    img.onerror = () => toast('Kuvaa ei voitu avata.', true);
    img.src = dataUrl;
  }

  function removeBackground() {
    bgData = null;
    bgImage = null;
    project.world = { w: 2000, h: 1400 };
    saveBackgroundStore();
    commit();
    fitView();
    toast('Taustakuva poistettu.');
  }

  // ======================================================================
  // Näkymä
  // ======================================================================
  function contentBounds() {
    if (bgData) return { minX: 0, minY: 0, maxX: bgData.w, maxY: bgData.h };
    let minX = 0, minY = 0, maxX = project.world.w, maxY = project.world.h;
    {
      const pts = [];
      project.cameras.forEach((c) => pts.push(c));
      project.nvrs.forEach((n) => pts.push(n));
      project.walls.forEach((w) => w.points.forEach((p) => pts.push(p)));
      project.cables.forEach((cb) => cb.points.forEach((p) => pts.push(p)));
      project.measures.forEach((m) => { pts.push(m.p1); pts.push(m.p2); });
      if (pts.length) {
        minX = Math.min(0, ...pts.map((p) => p.x));
        minY = Math.min(0, ...pts.map((p) => p.y));
        maxX = Math.max(project.world.w, ...pts.map((p) => p.x));
        maxY = Math.max(project.world.h, ...pts.map((p) => p.y));
      }
    }
    return { minX, minY, maxX, maxY };
  }

  function fitView() {
    const b = contentBounds();
    const w = Math.max(1, b.maxX - b.minX), h = Math.max(1, b.maxY - b.minY);
    const pad = 24;
    view.zoom = clamp(Math.min((cw - pad * 2) / w, (ch - pad * 2) / h), MIN_ZOOM, MAX_ZOOM);
    view.ox = (cw - w * view.zoom) / 2 - b.minX * view.zoom;
    view.oy = (ch - h * view.zoom) / 2 - b.minY * view.zoom;
    requestRender();
  }

  function hideEmpty() {
    emptyDismissed = true;
    emptyState.classList.add('hidden');
  }

  function updateEmptyState() {
    const empty = !bgData && project.cameras.length === 0 && project.walls.length === 0 &&
      project.nvrs.length === 0 && project.cables.length === 0;
    emptyState.classList.toggle('hidden', !(empty && !emptyDismissed));
  }

  // ======================================================================
  // Tallennus ja vienti
  // ======================================================================
  function saveFile(name, mime, content, isBase64) {
    if (bridge) {
      try {
        if (isBase64) bridge.saveBase64(name, mime, content);
        else bridge.saveText(name, mime, content);
        return;
      } catch (e) {
        toast('Tallennus epäonnistui: ' + e.message, true);
        return;
      }
    }
    let blob;
    if (isBase64) {
      const bin = atob(content);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      blob = new Blob([bytes], { type: mime });
    } else {
      blob = new Blob([content], { type: mime });
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    toast('Ladattu: ' + name);
  }

  window.onNativeSave = function (ok, message) {
    toast(message || (ok ? 'Tallennettu' : 'Tallennus epäonnistui'), !ok);
  };

  function saveProject() {
    syncCableEnds();
    const out = JSON.parse(JSON.stringify(project));
    out.app = APP_ID;
    out.version = FILE_VERSION;
    out.savedAt = new Date().toISOString();
    out.background = bgData ? { dataUrl: bgData.dataUrl, w: bgData.w, h: bgData.h, name: bgData.name } : null;
    const json = JSON.stringify(out);
    saveFile(safeFileName(project.name) + '_' + dateStamp() + '.json', 'application/json', json, false);
  }

  function openProjectPicker() {
    fileProject.value = '';
    fileProject.click();
  }

  fileProject.addEventListener('change', () => {
    const f = fileProject.files && fileProject.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try {
        data = JSON.parse(String(reader.result));
      } catch (e) {
        toast('Tiedosto ei ole kelvollinen JSON-projekti.', true);
        return;
      }
      if (!data || typeof data !== 'object' || (!Array.isArray(data.cameras) && data.app !== APP_ID)) {
        toast('Tiedosto ei ole Kamerasuunnittelijan projekti.', true);
        return;
      }
      loadProjectData(data, true);
    };
    reader.onerror = () => toast('Tiedoston lukeminen epäonnistui.', true);
    reader.readAsText(f, 'utf-8');
  });

  function loadProjectData(data, interactive) {
    project = sanitizeProject(data);
    selection = null;
    draft = null;
    scaleDraft = null;
    closeSheet();
    fovCache.clear();
    wallsVersion++;
    const bg = data.background;
    if (bg && typeof bg.dataUrl === 'string' && bg.dataUrl.indexOf('data:image') === 0) {
      const img = new Image();
      img.onload = () => {
        bgData = { dataUrl: bg.dataUrl, w: num(bg.w, img.naturalWidth), h: num(bg.h, img.naturalHeight), name: bg.name || 'tausta' };
        bgImage = img;
        project.world = { w: bgData.w, h: bgData.h };
        saveBackgroundStore();
        fitView();
        resetHistory();
        afterChange();
      };
      img.onerror = () => {
        bgData = null;
        bgImage = null;
        saveBackgroundStore();
        toast('Projektin taustakuvaa ei voitu lukea.', true);
        fitView();
      };
      img.src = bg.dataUrl;
    } else {
      bgData = null;
      bgImage = null;
      saveBackgroundStore();
      fitView();
    }
    hideEmpty();
    setTool('select');
    resetHistory();
    afterChange();
    if (interactive) toast('Projekti avattu: ' + project.name);
  }

  function newPlan() {
    confirmDialog('Uusi suunnitelma',
      'Nykyinen suunnitelma poistetaan näkymästä. Tallenna se ensin, jos haluat säilyttää sen. Jatketaanko?',
      'Aloita uusi', true).then((ok) => {
      if (!ok) return;
      project = newProject();
      bgData = null;
      bgImage = null;
      selection = null;
      draft = null;
      scaleDraft = null;
      fovCache.clear();
      closeSheet();
      saveBackgroundStore();
      setTool('select');
      resetHistory();
      afterChange();
      fitView();
      emptyDismissed = false;
      updateEmptyState();
    });
  }

  function exportPng() {
    syncCableEnds();
    const b = contentBounds();
    const margin = bgData ? 0 : 40;
    const minX = b.minX - margin, minY = b.minY - margin;
    const wW = (b.maxX - b.minX) + margin * 2, wH = (b.maxY - b.minY) + margin * 2;
    let s = 1;
    const maxSide = Math.max(wW, wH);
    if (maxSide > MAX_BG_SIDE) s = MAX_BG_SIDE / maxSide;
    else if (maxSide < 1600) s = Math.min(3, 1600 / maxSide);
    const mapW = Math.round(wW * s), mapH = Math.round(wH * s);
    const footer = 96;
    const oc = document.createElement('canvas');
    oc.width = mapW;
    oc.height = mapH + footer;
    const oc2 = oc.getContext('2d');
    const ev = { zoom: s, ox: -minX * s, oy: -minY * s };
    const uiScale = clamp(Math.max(mapW, mapH) / 1500, 1, 3);
    const prevSel = selection;
    selection = null;
    try {
      drawScene(oc2, ev, mapW, mapH, 1, { export: true, uiScale });
    } finally {
      selection = prevSel;
    }
    // Alatunniste
    oc2.setTransform(1, 0, 0, 1, 0, 0);
    oc2.fillStyle = '#151c24';
    oc2.fillRect(0, mapH, mapW, footer);
    oc2.fillStyle = '#263241';
    oc2.fillRect(0, mapH, mapW, 2);
    const t = totals();
    oc2.textAlign = 'left';
    oc2.textBaseline = 'alphabetic';
    oc2.fillStyle = '#f8fafc';
    oc2.font = '700 22px system-ui, Roboto, sans-serif';
    oc2.fillText(project.name || 'Kamerasuunnitelma', 18, mapH + 34);
    oc2.font = '15px system-ui, Roboto, sans-serif';
    oc2.fillStyle = '#cbd5e1';
    oc2.fillText('Kameroita ' + t.cameras + '  ·  NVR/kytkimiä ' + project.nvrs.length + '  ·  Kaapelia ' + fmt(t.cableTotal, 1) +
      ' m (sis. vara)  ·  PoE-teho ' + fmt(t.power, 1) + ' W', 18, mapH + 60);
    oc2.fillStyle = '#94a3b8';
    oc2.font = '13px system-ui, Roboto, sans-serif';
    oc2.fillText('Mittakaava: ' + (scaleIsSet() ? fmt(project.scale.pxPerM, 3) + ' px/m' : 'ei asetettu (oletus ' + DEFAULT_PPM + ' px/m)') +
      '  ·  Esteet ' + (project.settings.obstacles ? 'huomioitu' : 'ei huomioitu') + '  ·  ' + dateStamp() + '  ·  Kamerasuunnittelija', 18, mapH + 82);
    let dataUrl;
    try {
      dataUrl = oc.toDataURL('image/png');
    } catch (e) {
      toast('Kuvan luonti epäonnistui: ' + e.message, true);
      return;
    }
    const b64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
    saveFile(safeFileName(project.name) + '_' + dateStamp() + '.png', 'image/png', b64, true);
  }

  function csvCell(v) {
    const s = v === null || v === undefined ? '' : String(v);
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function csvNum(v, d) {
    if (!Number.isFinite(v)) return '';
    return v.toFixed(d).replace('.', ',');
  }

  function buildCsv() {
    syncCableEnds();
    const rows = [];
    const t = totals();
    rows.push(['Kamerasuunnittelija – laiteluettelo']);
    rows.push(['Projekti', project.name]);
    rows.push(['Päivämäärä', dateStamp()]);
    rows.push(['Mittakaava (px/m)', scaleIsSet() ? csvNum(project.scale.pxPerM, 4) : 'ei asetettu (oletus ' + DEFAULT_PPM + ')']);
    rows.push(['Kaapelin oletusvara (%)', csvNum(project.settings.cableExtraPct, 0)]);
    rows.push([]);
    rows.push(['KAMERAT']);
    rows.push(['Tunnus', 'Tyyppi', 'Resoluutio', 'HFoV (°)', 'Suunta (°)', 'Kantama (m)', 'Tunnistusvyöhyke (%)',
      'Tunnistusvyöhyke (m)', 'Pikselitiheys tunnistusvyöhykkeellä (px/m)', 'Teho (W)', 'Kytketty laitteeseen',
      'Kaapeli (m, sis. vara)', 'Väri', 'X (px)', 'Y (px)']);
    project.cameras.forEach((c) => {
      const nvr = connectedNvrOfCamera(c.id);
      const cab = cablesOf(c.id).reduce((s, cb) => s + cableTotalM(cb), 0);
      const det = c.range * c.detectPct / 100;
      rows.push([c.name, (CAMERA_TYPES[c.type] || CAMERA_TYPES.bullet).label, resolutionOf(c.resolution).label,
        csvNum(c.hfov, 0), csvNum(c.angle, 0), csvNum(c.range, 1), csvNum(c.detectPct, 0), csvNum(det, 1),
        csvNum(pixelDensity(c, det), 0), csvNum(num(c.power, 0), 1), nvr ? nvr.name : '', csvNum(cab, 1), c.color,
        csvNum(c.x, 0), csvNum(c.y, 0)]);
    });
    rows.push([]);
    rows.push(['NVR / KYTKIMET']);
    rows.push(['Tunnus', 'Tyyppi', 'Portit', 'Käytetyt portit', 'Kytketyt kamerat', 'PoE-kuorma (W)', 'PoE-budjetti (W)', 'Kaapelit (m)']);
    project.nvrs.forEach((n) => {
      const cams = camerasOfNvr(n.id);
      const load = cams.reduce((s, c) => s + num(c.power, 0), 0);
      const cabs = cablesOf(n.id);
      rows.push([n.name, NVR_TYPES[n.type].label, n.ports, cabs.length, cams.map((c) => c.name).join(', '),
        csvNum(load, 1), csvNum(n.poeBudget, 0), csvNum(cabs.reduce((s, cb) => s + cableTotalM(cb), 0), 1)]);
    });
    rows.push([]);
    rows.push(['KAAPELIT']);
    rows.push(['Nro', 'Alku', 'Loppu', 'Mitattu pituus (m)', 'Vara (%)', 'Pituus varalla (m)']);
    project.cables.forEach((cb, i) => {
      rows.push([i + 1, cb.fromId ? deviceName(cb.fromId) : 'vapaa piste', cb.toId ? deviceName(cb.toId) : 'vapaa piste',
        csvNum(cableRawM(cb), 2), csvNum(cableExtra(cb), 0), csvNum(cableTotalM(cb), 1)]);
    });
    rows.push([]);
    rows.push(['YHTEENVETO']);
    rows.push(['Kameroita yhteensä', t.cameras]);
    TYPE_ORDER.forEach((ty) => {
      const n = project.cameras.filter((c) => c.type === ty).length;
      if (n) rows.push(['  ' + CAMERA_TYPES[ty].label, n]);
    });
    rows.push(['NVR / kytkimiä', project.nvrs.length]);
    rows.push(['Kaapelireittejä', t.cables]);
    rows.push(['Kaapelia mitattu (m)', csvNum(t.cableRaw, 1)]);
    rows.push(['Kaapelia yhteensä varalla (m)', csvNum(t.cableTotal, 1)]);
    rows.push(['PoE-tehonkulutus yhteensä (W)', csvNum(t.power, 1)]);
    return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
  }

  function exportCsv() {
    saveFile(safeFileName(project.name) + '_laiteluettelo_' + dateStamp() + '.csv', 'text/csv', buildCsv(), false);
  }

  // ======================================================================
  // Yhteenveto, valikko, asetukset ja ohje
  // ======================================================================
  function showSummary() {
    syncCableEnds();
    const t = totals();
    const byType = TYPE_ORDER.map((ty) => ({ ty, n: project.cameras.filter((c) => c.type === ty).length }))
      .filter((x) => x.n > 0);
    const camRows = project.cameras.map((c) => {
      const nvr = connectedNvrOfCamera(c.id);
      const cab = cablesOf(c.id).reduce((s, cb) => s + cableTotalM(cb), 0);
      return '<tr><td><span class="dot" style="background:' + c.color + '"></span>' + esc(c.name) + '</td>' +
        '<td>' + esc((CAMERA_TYPES[c.type] || CAMERA_TYPES.bullet).label) + '</td>' +
        '<td>' + esc(resolutionOf(c.resolution).id) + '</td>' +
        '<td class="num">' + fmt(c.hfov, 0) + '°</td>' +
        '<td class="num">' + fmt(c.range, 1) + ' m</td>' +
        '<td class="num">' + fmt(num(c.power, 0), 1) + ' W</td>' +
        '<td>' + (nvr ? esc(nvr.name) : '–') + '</td>' +
        '<td class="num">' + (cab ? fmt(cab, 1) + ' m' : '–') + '</td></tr>';
    }).join('');
    const nvrRows = project.nvrs.map((n) => {
      const cams = camerasOfNvr(n.id);
      const load = cams.reduce((s, c) => s + num(c.power, 0), 0);
      const over = n.poeBudget > 0 && load > n.poeBudget;
      return '<tr><td>' + esc(n.name) + '</td><td>' + esc(NVR_TYPES[n.type].label) + '</td>' +
        '<td class="num">' + cablesOf(n.id).length + (n.ports ? ' / ' + n.ports : '') + '</td>' +
        '<td class="num" style="' + (over ? 'color:#f87171' : '') + '">' + fmt(load, 1) + (n.poeBudget ? ' / ' + fmt(n.poeBudget, 0) : '') + ' W</td></tr>';
    }).join('');
    const unconnected = project.cameras.filter((c) => cablesOf(c.id).length === 0).length;
    openModal({
      title: 'Yhteenveto – ' + (project.name || ''),
      html:
        '<div class="stat-grid">' +
          '<div class="stat"><div class="v">' + t.cameras + '</div><div class="l">kameraa</div></div>' +
          '<div class="stat"><div class="v">' + fmt(t.cableTotal, 0) + '</div><div class="l">m kaapelia</div></div>' +
          '<div class="stat"><div class="v">' + fmt(t.power, 0) + '</div><div class="l">W PoE</div></div>' +
        '</div>' +
        '<div class="info-box">' +
          (byType.length ? byType.map((x) => '<div class="kv"><span>' + CAMERA_TYPES[x.ty].label + '</span><b>' + x.n + ' kpl</b></div>').join('') : '<div>Ei kameroita.</div>') +
          '<div class="kv"><span>NVR / kytkimiä</span><b>' + project.nvrs.length + ' kpl</b></div>' +
          '<div class="kv"><span>Kaapelireittejä</span><b>' + t.cables + ' kpl</b></div>' +
          '<div class="kv"><span>Kaapelia mitattu</span><b>' + fmt(t.cableRaw, 1) + ' m</b></div>' +
          '<div class="kv"><span>Kaapelia varalla</span><b>' + fmt(t.cableTotal, 1) + ' m</b></div>' +
          '<div class="kv"><span>PoE-tehonkulutus</span><b>' + fmt(t.power, 1) + ' W</b></div>' +
          '<div class="kv"><span>Mittakaava</span><b class="' + (scaleIsSet() ? '' : 'warn') + '">' + (scaleIsSet() ? fmt(project.scale.pxPerM, 2) + ' px/m' : 'ei asetettu') + '</b></div>' +
          (unconnected ? '<div class="warn" style="margin-top:6px">' + unconnected + ' kameraa ilman kaapelia.</div>' : '') +
        '</div>' +
        (camRows ? '<h4>Kamerat</h4><div class="table-wrap"><table class="list"><thead><tr><th>Tunnus</th><th>Tyyppi</th><th>Res.</th><th class="num">HFoV</th><th class="num">Kantama</th><th class="num">Teho</th><th>NVR</th><th class="num">Kaapeli</th></tr></thead><tbody>' + camRows + '</tbody></table></div>' : '') +
        (nvrRows ? '<h4>NVR / kytkimet</h4><div class="table-wrap"><table class="list"><thead><tr><th>Tunnus</th><th>Tyyppi</th><th class="num">Portit</th><th class="num">PoE</th></tr></thead><tbody>' + nvrRows + '</tbody></table></div>' : ''),
      buttons: [
        { label: 'Vie CSV', onClick: () => { exportCsv(); } },
        { label: 'Vie PNG', onClick: () => { exportPng(); } },
        { label: 'Sulje', cls: 'primary' }
      ]
    });
  }

  const ICONS = {
    file: '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>',
    open: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8M7 21v-7h10v7"/></svg>',
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>',
    table: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    fit: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'
  };

  function menuItem(id, icon, title, sub, danger) {
    return '<button class="menu-item' + (danger ? ' danger' : '') + '" data-action="' + id + '">' + ICONS[icon] +
      '<span>' + title + (sub ? '<small>' + sub + '</small>' : '') + '</span></button>';
  }

  function showMenu() {
    const actions = {
      new: newPlan,
      open: openProjectPicker,
      save: saveProject,
      png: exportPng,
      csv: exportCsv,
      bg: pickImage,
      rmbg: () => confirmDialog('Poista taustakuva', 'Poistetaanko taustakuva? Kamerat ja muut kohteet säilyvät.', 'Poista', true)
        .then((ok) => { if (ok) removeBackground(); }),
      rename: renameProject,
      settings: showSettings,
      fit: fitView,
      help: showHelp
    };
    openModal({
      title: 'Valikko',
      html: '<div class="menu-list">' +
        menuItem('save', 'save', 'Tallenna projekti (.json)', 'Kamerat, esteet, kaapelit, mittakaava ja taustakuva') +
        menuItem('open', 'open', 'Avaa projekti (.json)', 'Lataa aiemmin tallennettu suunnitelma') +
        menuItem('new', 'file', 'Uusi suunnitelma', '') +
        '<div class="menu-sep"></div>' +
        menuItem('png', 'image', 'Vie kuva (.png)', 'Koko suunnitelma taustakuvineen ja yhteenvetoineen') +
        menuItem('csv', 'table', 'Vie laiteluettelo (.csv)', 'Kamerat, NVR:t, kaapelit ja yhteenveto') +
        '<div class="menu-sep"></div>' +
        menuItem('bg', 'image', bgData ? 'Vaihda taustakuva' : 'Lataa taustakuva', 'PNG, JPG tai WebP') +
        (bgData ? menuItem('rmbg', 'trash', 'Poista taustakuva', '', true) : '') +
        menuItem('rename', 'edit', 'Nimeä projekti', esc(project.name)) +
        menuItem('settings', 'gear', 'Asetukset', 'Kaapelivara, nimiöt, tunnistusvyöhykkeet') +
        menuItem('fit', 'fit', 'Sovita näkymä', '') +
        menuItem('help', 'help', 'Ohje', '') +
        '</div>',
      buttons: [{ label: 'Sulje', cls: 'primary' }],
      onOpen: () => {
        modalBody.querySelectorAll('.menu-item').forEach((b) => b.addEventListener('click', () => {
          const fn = actions[b.dataset.action];
          closeModal();
          if (fn) setTimeout(fn, 30);
        }));
      }
    });
  }

  function renameProject() {
    promptText('Nimeä projekti', 'Projektin nimi:', project.name).then((v) => {
      if (v === null) return;
      project.name = v.trim() || 'Nimetön suunnitelma';
      commit();
    });
  }

  function showSettings() {
    const s = project.settings;
    openModal({
      title: 'Asetukset',
      html:
        '<label class="fld"><span>Kaapelin oletusvara / nousuvara (%)</span>' +
        '<input type="number" inputmode="decimal" id="setExtra" min="0" max="500" step="1" value="' + s.cableExtraPct + '"></label>' +
        '<div class="switch-row"><span>Näytä nimiöt ja kaapelipituudet</span><button class="switch' + (s.showLabels ? ' on' : '') + '" id="setLabels"></button></div>' +
        '<div class="switch-row"><span>Näytä tunnistusvyöhykkeet</span><button class="switch' + (s.showDetect ? ' on' : '') + '" id="setDetect"></button></div>' +
        '<div class="switch-row"><span>Esteet katkaisevat näkökentät</span><button class="switch' + (s.obstacles ? ' on' : '') + '" id="setObs"></button></div>' +
        '<div class="info-box" style="margin-top:10px">Mittakaava: ' + (scaleIsSet() ? '<b>' + fmt(project.scale.pxPerM, 3) + ' px/m</b>' : '<span class="warn">ei asetettu (oletus ' + DEFAULT_PPM + ' px/m)</span>') +
        '<br>Kaapeleita, joilla on oma varaprosentti, ei muuteta.</div>',
      buttons: [
        { label: 'Peruuta' },
        {
          label: 'Tallenna', cls: 'primary', onClick: () => {
            s.cableExtraPct = clamp(num($('#setExtra').value, s.cableExtraPct), 0, 500);
            s.showLabels = $('#setLabels').classList.contains('on');
            s.showDetect = $('#setDetect').classList.contains('on');
            s.obstacles = $('#setObs').classList.contains('on');
            commit();
            refreshPanel();
            toast('Asetukset tallennettu.');
          }
        }
      ],
      onOpen: () => {
        modalBody.querySelectorAll('.switch').forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
      }
    });
  }

  function showHelp() {
    openModal({
      title: 'Ohje',
      html:
        '<h4>1. Taustakuva ja mittakaava</h4>' +
        '<ul><li>Lataa pohjakuva tai ilmakuva kuvakepainikkeella (yläpalkki) tai valikosta.</li>' +
        '<li>Zoomaa kahdella sormella, siirrä karttaa vetämällä tyhjästä kohdasta.</li>' +
        '<li>Valitse <b>Mittakaava</b>, napauta kaksi pistettä (esim. rakennuksen seinän päät) ja syötä niiden todellinen etäisyys metreinä.</li></ul>' +
        '<h4>2. Kamerat</h4>' +
        '<ul><li>Valitse <b>Kamera</b> ja napauta paikka kartalta.</li>' +
        '<li>Valittua kameraa voi siirtää vetämällä. Kierrä valkoisesta kahvasta, säädä kantamaa vetämällä värillistä vinoneliötä.</li>' +
        '<li>Paneelissa voi muuttaa nimen, tyypin, näkökulman (HFoV), kantaman, tunnistusvyöhykkeen, resoluution, tehon ja värin.</li>' +
        '<li>Paneeli näyttää pikselitiheyden (px/m) ja DORI-luokan (havaitseminen 25, tarkkailu 62, tunnistaminen 125, yksilöinti 250 px/m).</li></ul>' +
        '<h4>3. Esteet</h4>' +
        '<ul><li>Valitse <b>Este</b> ja napauta seinän / aidan pisteet. Lopeta <b>Valmis</b>-painikkeella tai sulje muoto napauttamalla aloituspistettä.</li>' +
        '<li>Esteet katkaisevat näkökentän (2D raycasting). Yläpalkin talokuvake kytkee vaikutuksen päälle/pois.</li></ul>' +
        '<h4>4. NVR ja kaapelointi</h4>' +
        '<ul><li>Lisää <b>NVR</b> / PoE-kytkin kartalle.</li>' +
        '<li>Valitse <b>Kaapeli</b>, napauta ensin kameraa, sitten reitin taitepisteet ja lopuksi NVR:ää. Kaapelin pituuteen lisätään varaprosentti (oletus 15 %).</li></ul>' +
        '<h4>5. Mittaus, yhteenveto ja vienti</h4>' +
        '<ul><li><b>Mittaa</b>-työkalulla saat kahden pisteen välisen etäisyyden.</li>' +
        '<li>Σ-painike avaa yhteenvedon (kamerat, kaapelimetrit, PoE-teho).</li>' +
        '<li>Valikosta voit tallentaa ja avata projektin (.json), viedä kuvan (.png) ja laiteluettelon (.csv).</li>' +
        '<li>Suunnitelma tallentuu myös automaattisesti laitteeseen.</li></ul>' +
        '<p style="color:var(--muted);font-size:12px">Versio ' + esc(bridge && bridge.appVersion ? bridge.appVersion() : 'web') + '</p>',
      buttons: [{ label: 'Sulje', cls: 'primary' }]
    });
  }

  // ======================================================================
  // Takaisin-painike (Android)
  // ======================================================================
  window.handleBack = function () {
    if (!modalBackdrop.classList.contains('hidden')) {
      closeModal();
      return true;
    }
    if (draft) {
      draft = null;
      updateHint();
      requestRender();
      return true;
    }
    if (scaleDraft) {
      scaleDraft = null;
      updateHint();
      requestRender();
      return true;
    }
    if (selection) {
      clearSelection();
      return true;
    }
    if (tool !== 'select') {
      setTool('select');
      return true;
    }
    flushAutosave();
    return false;
  };

  // ======================================================================
  // Painikkeiden kytkennät
  // ======================================================================
  document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('#btnMenu').addEventListener('click', showMenu);
  $('#btnUndo').addEventListener('click', undo);
  $('#btnRedo').addEventListener('click', redo);
  $('#btnImage').addEventListener('click', pickImage);
  $('#btnSummary').addEventListener('click', showSummary);
  $('#btnObstacles').addEventListener('click', () => {
    project.settings.obstacles = !project.settings.obstacles;
    fovCache.clear();
    commit();
    if (selection && selection.kind === 'wall') refreshPanel();
    toast(project.settings.obstacles ? 'Esteet katkaisevat näkökentät' : 'Esteiden vaikutus pois päältä');
  });
  $('#btnZoomIn').addEventListener('click', () => zoomAt(cw / 2, ch / 2, 1.35));
  $('#btnZoomOut').addEventListener('click', () => zoomAt(cw / 2, ch / 2, 1 / 1.35));
  $('#btnFit').addEventListener('click', fitView);
  $('#draftDone').addEventListener('click', () => finishDraft(false));
  $('#draftUndo').addEventListener('click', () => {
    if (draft && draft.points.length) {
      draft.points.pop();
      if (!draft.points.length) draft = null;
      updateHint();
      requestRender();
    }
  });
  $('#draftCancel').addEventListener('click', () => {
    draft = null;
    updateHint();
    requestRender();
  });
  $('#sheetClose').addEventListener('click', clearSelection);
  $('#sheetCollapse').addEventListener('click', () => sheet.classList.toggle('collapsed'));
  $('#sheetTitle').addEventListener('click', () => sheet.classList.toggle('collapsed'));
  $('#emptyLoadImage').addEventListener('click', pickImage);
  $('#emptyOpenProject').addEventListener('click', openProjectPicker);
  $('#emptyBlank').addEventListener('click', () => {
    hideEmpty();
    toast('Aloita lisäämällä kamera tai piirtämällä esteitä.');
  });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { if (selection) { e.preventDefault(); deleteSelected(); } return; }
    if (e.key === 'Enter' && draft) { finishDraft(false); return; }
    if (e.key === 'Escape') { window.handleBack(); }
  });

  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 200));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAutosave();
  });
  window.addEventListener('pagehide', flushAutosave);

  // ======================================================================
  // Käynnistys
  // ======================================================================
  function init() {
    resizeCanvas();
    let restored = false;
    const saved = store.read('project');
    if (saved) {
      try {
        project = sanitizeProject(JSON.parse(saved));
        restored = true;
      } catch (e) {
        project = newProject();
      }
    }
    const savedBg = store.read('background');
    if (savedBg) {
      try {
        const bg = JSON.parse(savedBg);
        if (bg && typeof bg.dataUrl === 'string') {
          const img = new Image();
          img.onload = () => {
            bgData = { dataUrl: bg.dataUrl, w: num(bg.w, img.naturalWidth), h: num(bg.h, img.naturalHeight), name: bg.name || 'tausta' };
            bgImage = img;
            if (!restored) project.world = { w: bgData.w, h: bgData.h };
            emptyDismissed = true;
            updateEmptyState();
            fitView();
          };
          img.src = bg.dataUrl;
          emptyDismissed = true;
        }
      } catch (e) {
        bgData = null;
      }
    }
    if (restored && (project.cameras.length || project.walls.length || project.nvrs.length)) emptyDismissed = true;
    resetHistory();
    afterChange();
    updateHint();
    fitView();
    updateEmptyState();
  }

  init();

  // Testaus- ja kehitysapu
  window.__ks = {
    get project() { return project; },
    get view() { return view; },
    loadProjectData,
    computeFov,
    buildCsv,
    exportPng,
    setTool,
    select
  };
})();
