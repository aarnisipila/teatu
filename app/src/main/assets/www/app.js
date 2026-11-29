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
  const ZONE_COLOR = '#a3e635';
  const TARGET_H = 1.7;            // henkilön pään korkeus (m) katvealuelaskennassa
  const SIM_W_M = 3.0;             // simulaationäkymän leveys (m)
  const SIM_H_M = 2.1;             // simulaationäkymän korkeus (m)

  const DEFAULT_PRICING = {
    camera: { bullet: 120, dome: 130, ptz: 650, panorama: 450, thermal: 1200 },
    nvr: { nvr: 350, switch: 150, nvrpoe: 450 },
    cablePerM: 1.2,
    accessoryPerCamera: 25,
    hddPerTB: 30,
    laborRate: 65,
    laborPerCamera: 1.5,
    laborPerNvr: 2,
    laborPerCableM: 0.05,
    setupHours: 2,
    travel: 50,
    discountPct: 0,
    vatPct: 25.5,
    household: { enabled: true, pct: 40, selfRisk: 150, max: 2100 }
  };

  // Tyypilliset bittinopeudet (Mbps), H.265, 15 kuvaa/s
  const BITRATES = { '720p': 0.8, '1080p': 1.5, '4MP': 2.5, '5MP': 3, '6MP': 3.5, '4K': 5, '12MP': 8, '384x288': 0.5, '640x512': 0.8 };
  const CODECS = {
    h264: { label: 'H.264', f: 1.7 },
    h265: { label: 'H.265', f: 1 },
    h265p: { label: 'H.265+ / älykoodekki', f: 0.55 }
  };
  const HDD_SIZES = [1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];

  const DEFAULT_CATALOG = [
    { id: 'cat_c1', kind: 'camera', name: 'Bullet 4MP 2,8 mm', type: 'bullet', resolution: '4MP', hfov: 103, range: 25, power: 6, price: 120 },
    { id: 'cat_c2', kind: 'camera', name: 'Bullet 4MP 6 mm (tele)', type: 'bullet', resolution: '4MP', hfov: 54, range: 50, power: 6, price: 140 },
    { id: 'cat_c3', kind: 'camera', name: 'Varifocal Bullet 4MP 2,8–12 mm', type: 'bullet', resolution: '4MP', hfov: 60, range: 50, power: 9, price: 240 },
    { id: 'cat_c4', kind: 'camera', name: 'Dome 4MP 2,8 mm', type: 'dome', resolution: '4MP', hfov: 103, range: 20, power: 5, price: 130 },
    { id: 'cat_c5', kind: 'camera', name: 'Dome 8MP (4K) 2,8 mm', type: 'dome', resolution: '4K', hfov: 110, range: 25, power: 7, price: 220 },
    { id: 'cat_c6', kind: 'camera', name: 'PTZ 4MP 25× zoom', type: 'ptz', resolution: '4MP', hfov: 58, range: 150, power: 25, price: 650 },
    { id: 'cat_c7', kind: 'camera', name: 'Fisheye 12MP 360°', type: 'panorama', resolution: '12MP', hfov: 360, range: 15, power: 9, price: 450 },
    { id: 'cat_c8', kind: 'camera', name: 'Lämpökamera 384×288 10 mm', type: 'thermal', resolution: '384x288', hfov: 37, range: 80, power: 8, price: 1200 },
    { id: 'cat_n1', kind: 'nvr', name: 'NVR 8 kanavaa, 8 × PoE', type: 'nvrpoe', ports: 8, poeBudget: 80, price: 350 },
    { id: 'cat_n2', kind: 'nvr', name: 'NVR 16 kanavaa', type: 'nvr', ports: 16, poeBudget: 0, price: 450 },
    { id: 'cat_n3', kind: 'nvr', name: 'PoE-kytkin 8 porttia, 120 W', type: 'switch', ports: 8, poeBudget: 120, price: 150 },
    { id: 'cat_n4', kind: 'nvr', name: 'PoE-kytkin 16 porttia, 250 W', type: 'switch', ports: 16, poeBudget: 250, price: 320 }
  ];

  const DEFAULT_TERMS = 'Tarjous on voimassa ilmoitetun ajan tarjouksen päiväyksestä.\n' +
    'Hinnat sisältävät laitteet, tarvikkeet, asennuksen, käyttöönoton ja käyttöopastuksen tarjouksessa kuvatussa laajuudessa.\n' +
    'Laitteilla on valmistajan takuu. Mahdolliset lisätyöt laskutetaan tuntihinnan mukaan erikseen sovittaessa.\n' +
    'Työn osuus on yksityishenkilölle kotitalousvähennyskelpoista.\n' +
    'Kameravalvonnasta on ilmoitettava kohteessa näkyvästi (tietosuojalainsäädäntö).';

  const TOOL_HINTS = {
    select:  'Napauta kohdetta valitaksesi. Vedä laitetta siirtääksesi. Kahdella sormella zoomaus ja siirto.',
    camera:  'Napauta kartalta kameran paikka.',
    nvr:     'Napauta kartalta NVR:n / PoE-kytkimen paikka.',
    wall:    'Napauta esteviivan pisteet. Napauta aloituspistettä sulkeaksesi muodon.',
    cable:   'Aloita napauttamalla kameraa tai NVR:ää, lisää taitepisteet ja päätä laitteeseen.',
    measure: 'Napauta kaksi pistettä mitataksesi etäisyyden.',
    scale:   'Napauta kaksi pistettä, joiden todellinen etäisyys tunnetaan.',
    zone:    'Piirrä valvottava alue napauttamalla kulmapisteet. Sovellus laskee peiton ja näyttää katvealueet.',
    note:    'Napauta kohtaa, johon haluat merkinnän (esim. Pääovi, Autokatos).'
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
  let profile = defaultProfile();
  let project = newProject();
  let presenting = false;
  const coverageCache = new Map();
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
      settings: { obstacles: true, cableExtraPct: 15, showLabels: true, showDetect: true, showCoverage: true },
      cameras: [],
      nvrs: [],
      walls: [],
      cables: [],
      measures: [],
      zones: [],
      markers: [],
      extras: [],
      customer: { name: '', address: '', contact: '', phone: '', email: '' },
      offer: { number: defaultOfferNumber(), date: dateStamp(), validDays: 30, intro: '' },
      pricing: clone(profile && profile.pricing ? profile.pricing : DEFAULT_PRICING),
      recording: { codec: 'h265', fps: 15, mode: 'continuous', activityPct: 30, days: 30, hddTB: 0 },
      approval: null,
      counters: { camera: 0, nvr: 0, sw: 0, zone: 0 }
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
      cable: project.cables, measure: project.measures, zone: project.zones, marker: project.markers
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

  function vfovDeg(cam) {
    if (cam.hfov >= 180) return 180;
    return 2 * Math.atan(Math.tan(cam.hfov / 2 * DEG) * 9 / 16) / DEG;
  }

  function optimalTilt(cam) {
    const vf = vfovDeg(cam);
    const H = num(cam.mountHeight, 3);
    const up = H > TARGET_H ? Math.atan((H - TARGET_H) / Math.max(1, cam.range)) / DEG : 0;
    return clamp(up + vf / 2, 0, 90);
  }

  function effectiveTilt(cam) {
    return cam.tiltAuto !== false ? optimalTilt(cam) : clamp(num(cam.tilt, 15), 0, 90);
  }

  /** Asennusgeometria metreinä: katve kameran alla ja kallistuksen rajoittama kantama. */
  function camGeometry(cam) {
    const vf = vfovDeg(cam);
    if (cam.hfov >= 180 || cam.type === 'panorama') {
      return { near: 0, nearHead: 0, far: Infinity, effRange: cam.range, vfov: vf, tilt: 90 };
    }
    const H = num(cam.mountHeight, 3);
    const t = effectiveTilt(cam);
    const lower = t + vf / 2, upper = t - vf / 2;
    const near = lower >= 89.9 ? 0 : H / Math.tan(lower * DEG);
    const nearHead = (lower >= 89.9 || H <= TARGET_H) ? 0 : (H - TARGET_H) / Math.tan(lower * DEG);
    let far = Infinity;
    if (upper > 0.05 && H > TARGET_H) far = (H - TARGET_H) / Math.tan(upper * DEG) + 1e-6;
    return {
      near: Math.min(near, cam.range),
      nearHead: Math.min(nearHead, cam.range),
      far,
      effRange: Math.min(cam.range, far),
      vfov: vf,
      tilt: t
    };
  }

  function computeFov(cam, segsAll, p) {
    const g = camGeometry(cam);
    const R = Math.max(0.01, g.effRange) * p;
    const full = cam.hfov >= 359.5;
    const nearPx = full ? 0 : g.near * p;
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

    const outer = [], inner = [], nearPts = [], dists = [];
    const Rdet = Math.min(R, Math.max(0.01, num(cam.range, 10)) * p * clamp(num(cam.detectPct, 50), 0, 100) / 100);
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const dx = Math.cos(a), dy = Math.sin(a);
      const d = segs.length ? castRay(c.x, c.y, dx, dy, R, segs) : R;
      dists.push(d);
      outer.push({ x: c.x + dx * d, y: c.y + dy * d });
      const di = Math.min(d, Rdet);
      inner.push({ x: c.x + dx * di, y: c.y + dy * di });
      if (nearPx > 0) {
        const dn = Math.min(d, nearPx);
        nearPts.push({ x: c.x + dx * dn, y: c.y + dy * dn });
      }
    }
    return {
      outer, inner, nearPts: nearPx > 0 ? nearPts : null, full, R, Rdet, nearPx,
      blocked: segs.length > 0, angles, dists, start, end, geom: g
    };
  }

  function fovKey(cam, p) {
    return [cam.x, cam.y, cam.angle, cam.hfov, cam.range, cam.detectPct, cam.type, cam.mountHeight, cam.tilt,
      cam.tiltAuto !== false ? 1 : 0, p, project.settings.obstacles ? 1 : 0, wallsVersion].join('|');
  }

  function getFov(cam, segs, p) {
    const key = fovKey(cam, p);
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
      polyPath(c, fov.outer, fov.full, cam, fov.nearPts);
      c.fillStyle = hexToRgba(col, isSel ? 0.24 : 0.15);
      c.fill();
      c.strokeStyle = hexToRgba(col, isSel ? 0.95 : 0.7);
      c.lineWidth = (isSel ? 2 : 1.3) * k;
      if (cam.type === 'thermal') c.setLineDash([8 * k, 4 * k]);
      c.stroke();
      c.setLineDash([]);

      // Tunnistusvyöhyke
      if (project.settings.showDetect && cam.detectPct > 0 && cam.detectPct < 100) {
        polyPath(c, fov.inner, fov.full, cam, fov.nearPts);
        c.fillStyle = hexToRgba(col, isSel ? 0.26 : 0.18);
        c.fill();
        c.setLineDash([4 * k, 4 * k]);
        c.strokeStyle = hexToRgba(col, 0.75);
        c.lineWidth = k;
        c.stroke();
        c.setLineDash([]);
      }

      // Katvealue kameran alla (valittu kamera)
      if (isSel && fov.nearPts && fov.nearPx > 2 * k) {
        c.beginPath();
        c.moveTo(cam.x, cam.y);
        fov.nearPts.forEach((pt) => c.lineTo(pt.x, pt.y));
        c.closePath();
        c.fillStyle = 'rgba(239,68,68,0.2)';
        c.fill();
        c.setLineDash([3 * k, 3 * k]);
        c.strokeStyle = 'rgba(248,113,113,0.85)';
        c.lineWidth = 1.2 * k;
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

    // Valvottavat alueet ja katvealueet
    project.zones.forEach((z) => {
      if (z.points.length < 3) return;
      const isSel = selection && selection.kind === 'zone' && selection.id === z.id;
      const zonePath = () => {
        c.beginPath();
        z.points.forEach((pt, i) => { if (i) c.lineTo(pt.x, pt.y); else c.moveTo(pt.x, pt.y); });
        c.closePath();
      };
      c.save();
      zonePath();
      c.fillStyle = 'rgba(163,230,53,0.06)';
      c.fill();
      if (project.settings.showCoverage) {
        const cov = zoneCoverage(z);
        if (cov && cov.canvas) {
          c.clip();
          c.imageSmoothingEnabled = true;
          c.drawImage(cov.canvas, cov.minX, cov.minY, cov.nx * cov.cell, cov.ny * cov.cell);
        }
      }
      c.restore();
      zonePath();
      c.setLineDash([10 * k, 6 * k]);
      c.strokeStyle = isSel ? '#ecfccb' : ZONE_COLOR;
      c.lineWidth = (isSel ? 3 : 2) * k;
      c.stroke();
      c.setLineDash([]);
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
      c.strokeStyle = draft.kind === 'cable' ? CABLE_COLOR : (draft.kind === 'wall' ? '#93c5fd' : (draft.kind === 'zone' ? ZONE_COLOR : MEASURE_COLOR));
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

    // Alueiden nimiöt ja peitto
    project.zones.forEach((z) => {
      if (z.points.length < 3) return;
      const s = toScreen(sv, polygonCentroid(z.points));
      const cov = zoneCoverage(z);
      labels.push({ x: s.x, y: s.y, text: z.name + (cov && project.cameras.length ? ' · peitto ' + fmt(cov.pct, 0) + ' %' : ''), color: '#1a2e05', bg: ZONE_COLOR });
    });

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

    // Merkinnät
    project.markers.forEach((m) => {
      const s = toScreen(sv, m);
      const isSel = selection && selection.kind === 'marker' && selection.id === m.id;
      if (isSel) {
        c.beginPath();
        c.arc(s.x, s.y, 14, 0, Math.PI * 2);
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2;
        c.stroke();
      }
      c.beginPath();
      c.arc(s.x, s.y, 8, 0, Math.PI * 2);
      c.fillStyle = m.color;
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.5;
      c.stroke();
      labels.push({ x: s.x, y: s.y - 21, text: m.text, color: '#f8fafc', bg: hexToRgba(m.color, 0.94), dark: isLight(m.color) });
    });

    // Valinnan kahvat
    if (!opts.export && !presenting) {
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
      if (sel && (selection.kind === 'wall' || selection.kind === 'cable' || selection.kind === 'zone')) {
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

  function polyPath(c, pts, full, cam, nearPts) {
    c.beginPath();
    if (!pts.length) return;
    const ring = !full && nearPts && nearPts.length === pts.length;
    if (full) {
      c.moveTo(pts[0].x, pts[0].y);
    } else if (ring) {
      c.moveTo(nearPts[0].x, nearPts[0].y);
      c.lineTo(pts[0].x, pts[0].y);
    } else {
      c.moveTo(cam.x, cam.y);
      c.lineTo(pts[0].x, pts[0].y);
    }
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    if (ring) for (let i = nearPts.length - 1; i >= 0; i--) c.lineTo(nearPts[i].x, nearPts[i].y);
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
    if (sel && (selection.kind === 'wall' || selection.kind === 'cable' || selection.kind === 'zone')) {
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
    for (let i = project.markers.length - 1; i >= 0; i--) {
      const m = project.markers[i];
      if (dist(sp, toScreen(view, m)) <= HIT_PX) return { kind: 'marker', obj: m };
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
    for (let i = project.zones.length - 1; i >= 0; i--) {
      const z = project.zones[i];
      const pts = z.points;
      for (let j = 0; j < pts.length; j++) {
        if (distToSegment(w, pts[j], pts[(j + 1) % pts.length]) <= tolW) return { kind: 'zone', obj: z };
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
    const draggable = !presenting && tool === 'select' && hit && ['rotate', 'rangeHandle', 'vertex', 'mvertex', 'camera', 'nvr', 'marker'].indexOf(hit.kind) >= 0;
    if (!draggable) {
      g.type = 'pan';
      return;
    }
    g.type = 'drag';
    if (hit.kind === 'camera' || hit.kind === 'nvr' || hit.kind === 'marker') {
      select(hit.kind, hit.obj.id, false);
      const w = toWorld(g.start.x, g.start.y);
      g.offset = { x: hit.obj.x - w.x, y: hit.obj.y - w.y };
    }
  }

  function updateDrag(p) {
    const hit = gesture.hit;
    const w = toWorld(p.x, p.y);
    if (hit.kind === 'camera' || hit.kind === 'nvr' || hit.kind === 'marker') {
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
    if (presenting) {
      if (hit && hit.kind === 'camera') showCameraView(hit.obj);
      return;
    }
    switch (tool) {
      case 'select':
        if (hit && ['camera', 'nvr', 'wall', 'cable', 'measure', 'zone', 'marker'].indexOf(hit.kind) >= 0) {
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
      case 'zone':
        tapZone(sp, w);
        break;
      case 'note':
        addMarker(w);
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
      color: COLORS[(n - 1) % COLORS.length],
      model: '',
      price: null,
      notes: '',
      mountHeight: 3,
      tilt: 15,
      tiltAuto: true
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
      poeBudget: type === 'nvr' ? 0 : 120,
      model: '',
      price: null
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

  function tapZone(sp, w) {
    if (!draft || draft.kind !== 'zone') draft = { kind: 'zone', points: [] };
    const pts = draft.points;
    if (pts.length >= 3 && dist(sp, toScreen(view, pts[0])) <= HIT_PX) {
      finishDraft(true);
      return;
    }
    const snap = snapToWallVertex(sp.x, sp.y);
    pts.push(snap || { x: w.x, y: w.y });
    updateHint();
  }

  function addMarker(w) {
    promptText('Uusi merkintä', 'Merkinnän teksti (esim. Pääovi, Autokatos, Arvokas varasto):', '').then((txt) => {
      if (txt === null || !txt.trim()) return;
      const m = { id: uid('mrk'), x: w.x, y: w.y, text: txt.trim().slice(0, 80), color: '#f97316' };
      project.markers.push(m);
      commit();
      setTool('select');
      select('marker', m.id, true);
    });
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
    } else if (draft.kind === 'zone') {
      if (draft.points.length >= 3) {
        project.counters.zone = (project.counters.zone || 0) + 1;
        const z = { id: uid('zone'), name: 'Alue ' + project.counters.zone, points: draft.points.slice() };
        project.zones.push(z);
        draft = null;
        commit();
        const cov = zoneCoverage(z);
        toast(z.name + ' lisätty – valvonnan peitto ' + fmt(cov ? cov.pct : 0, 0) + ' %.');
        setTool('select');
        select('zone', z.id, true);
      } else {
        toast('Alueessa on oltava vähintään kolme pistettä.', true);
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
      if ((draft.points.length >= 2 && (draft.kind === 'wall' || draft.kind === 'cable')) || (draft.kind === 'zone' && draft.points.length >= 3)) {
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
      } else if (draft.kind === 'zone') {
        text = 'Alue: ' + draft.points.length + ' pistettä. Napauta aloituspistettä tai Valmis sulkeaksesi alueen.';
        showActions = true;
      } else if (draft.kind === 'measure') {
        text = 'Napauta toinen piste.';
      }
    }
    if (tool === 'scale' && scaleDraft && !scaleDraft.p2) text = 'Napauta toinen piste.';
    if (tool === 'scale' && !scaleDraft && scaleIsSet()) {
      text = 'Nykyinen mittakaava ' + fmt(project.scale.pxPerM, 2) + ' px/m. Napauta kaksi pistettä asettaaksesi uuden.';
    }
    const visible = !presenting && (tool !== 'select' || !!draft);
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
    if (presenting) { updateLegend(); updatePresentCoverageButton(); }
    updateUndoButtons();
    updateObstacleButton();
    scheduleAutosave();
    requestRender();
  }

  function updateStats() {
    const t = totals();
    $('#projectTitle').textContent = project.name || 'Nimetön suunnitelma';
    let price = 0;
    try { price = buildQuote().gross; } catch (e) { price = 0; }
    $('#projectStats').textContent = t.cameras + ' kameraa · ' + fmt(t.cableTotal, 0) + ' m · ' +
      fmt(t.power, 0) + ' W · ' + fmt(price, 0) + ' €' + (scaleIsSet() ? '' : ' · mittakaava puuttuu');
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
      p.settings.showCoverage = src.settings.showCoverage !== false;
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
        color: /^#[0-9a-fA-F]{3,6}$/.test(c.color || '') ? c.color : COLORS[i % COLORS.length],
        model: typeof c.model === 'string' ? c.model.slice(0, 80) : '',
        price: (c.price === null || c.price === undefined || c.price === '') ? null : clamp(num(c.price, 0), 0, 1e6),
        notes: typeof c.notes === 'string' ? c.notes.slice(0, 1000) : '',
        mountHeight: clamp(num(c.mountHeight, 3), 0.5, 40),
        tilt: clamp(num(c.tilt, 15), 0, 90),
        tiltAuto: c.tiltAuto !== false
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
        poeBudget: clamp(num(n.poeBudget, 0), 0, 10000),
        model: typeof n.model === 'string' ? n.model.slice(0, 80) : '',
        price: (n.price === null || n.price === undefined || n.price === '') ? null : clamp(num(n.price, 0), 0, 1e6)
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
    (Array.isArray(src.zones) ? src.zones : []).forEach((z, i) => {
      const pts = (z && Array.isArray(z.points) ? z.points : []).map(validPt).filter(Boolean);
      if (pts.length >= 3) p.zones.push({ id: String(z.id || uid('zone')), name: String(z.name || ('Alue ' + (i + 1))).slice(0, 60), points: pts });
    });
    (Array.isArray(src.markers) ? src.markers : []).forEach((m) => {
      if (!m || !Number.isFinite(+m.x) || !Number.isFinite(+m.y)) return;
      p.markers.push({
        id: String(m.id || uid('mrk')), x: +m.x, y: +m.y,
        text: String(m.text || 'Merkintä').slice(0, 80),
        color: /^#[0-9a-fA-F]{3,6}$/.test(m.color || '') ? m.color : '#f97316'
      });
    });
    (Array.isArray(src.extras) ? src.extras : []).forEach((e) => {
      if (!e || !e.desc) return;
      p.extras.push({
        id: String(e.id || uid('ext')), desc: String(e.desc).slice(0, 120),
        qty: clamp(num(e.qty, 1), 0, 1e6), unit: String(e.unit || 'kpl').slice(0, 10),
        price: clamp(num(e.price, 0), -1e6, 1e6), labor: !!e.labor
      });
    });
    const strObj = (o, keys) => {
      const r = {};
      keys.forEach((k) => { r[k] = o && typeof o[k] === 'string' ? o[k].slice(0, 300) : ''; });
      return r;
    };
    p.customer = strObj(src.customer, ['name', 'address', 'contact', 'phone', 'email']);
    if (src.offer) {
      p.offer = {
        number: String(src.offer.number || p.offer.number).slice(0, 40),
        date: /^\d{4}-\d{2}-\d{2}$/.test(src.offer.date || '') ? src.offer.date : p.offer.date,
        validDays: clamp(Math.round(num(src.offer.validDays, 30)), 0, 3650),
        intro: typeof src.offer.intro === 'string' ? src.offer.intro.slice(0, 4000) : ''
      };
    }
    p.pricing = mergePricing(src.pricing || (profile && profile.pricing));
    if (src.recording) {
      const r = src.recording;
      p.recording = {
        codec: CODECS[r.codec] ? r.codec : 'h265',
        fps: clamp(Math.round(num(r.fps, 15)), 1, 60),
        mode: r.mode === 'motion' ? 'motion' : 'continuous',
        activityPct: clamp(num(r.activityPct, 30), 1, 100),
        days: clamp(Math.round(num(r.days, 30)), 1, 3650),
        hddTB: clamp(num(r.hddTB, 0), 0, 10000)
      };
    }
    if (src.approval && typeof src.approval.signature === 'string' && src.approval.signature.indexOf('data:image') === 0) {
      p.approval = { name: String(src.approval.name || '').slice(0, 120), date: String(src.approval.date || ''), signature: src.approval.signature };
    }
    const ids = new Set(p.cameras.map((c) => c.id).concat(p.nvrs.map((n) => n.id)));
    p.cables.forEach((cb) => {
      if (cb.fromId && !ids.has(cb.fromId)) cb.fromId = null;
      if (cb.toId && !ids.has(cb.toId)) cb.toId = null;
    });
    const cnt = src.counters || {};
    p.counters = {
      camera: Math.max(num(cnt.camera, 0), p.cameras.length),
      nvr: Math.max(num(cnt.nvr, 0), p.nvrs.filter((n) => n.type !== 'switch').length),
      sw: Math.max(num(cnt.sw, 0), p.nvrs.filter((n) => n.type === 'switch').length),
      zone: Math.max(num(cnt.zone, 0), p.zones.length)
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
    if (kind === 'zone') return polygonCentroid(obj.points);
    if (kind === 'marker') return obj;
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
    else if (k === 'zone') buildZonePanel(obj);
    else if (k === 'marker') buildMarkerPanel(obj);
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
    const models = profile.catalog.filter((m) => m.kind === 'camera');
    const modelOpts = '<option value="">— Omat arvot —</option>' + models.map((m) =>
      '<option value="' + esc(m.id) + '"' + (cam.model === m.name ? ' selected' : '') + '>' + esc(m.name) + ' · ' + fmt(m.price, 0) + ' €</option>').join('');
    const wide = cam.hfov >= 180 || cam.type === 'panorama';

    sheetBody.innerHTML =
      '<label class="fld"><span>Tuotemalli (tuotekirjasto)</span><select id="fModel">' + modelOpts + '</select></label>' +
      '<div class="two-col">' +
        '<label class="fld"><span>Nimi / tunnus</span><input type="text" id="fName" maxlength="40" value="' + esc(cam.name) + '"></label>' +
        '<label class="fld"><span>Kameratyyppi</span><select id="fType">' + typeOpts + '</select></label>' +
      '</div>' +
      rangeField('Suunta (0° = ylös, myötäpäivään)', 'angle', Math.round(cam.angle), 0, 359, 1, '°') +
      rangeField('Vaakasuuntainen näkökulma (HFoV)', 'hfov', cam.hfov, 10, 360, 1, '°') +
      rangeField('Kantama / maksimietäisyys', 'range', cam.range, 1, 500, 0.5, 'm') +
      rangeField('Tunnistusvyöhyke (% kantamasta)', 'detectPct', cam.detectPct, 0, 100, 1, '%') +
      '<div class="section-title">Asennus</div>' +
      rangeField('Asennuskorkeus', 'mountHeight', cam.mountHeight, 0.5, 15, 0.1, 'm') +
      (wide ? '<p class="small-muted">Panoraama- ja kalansilmäkamerat asennetaan yleensä kattoon, joten kallistusta ei lasketa.</p>' :
        '<div class="fld"><div class="fld-label"><span>Kallistus alaspäin</span><button class="link-btn" id="bTiltAuto">' +
        (cam.tiltAuto !== false ? 'automaattinen ✓' : 'aseta automaattiseksi') + '</button></div>' +
        '<div class="range-row"><input type="range" data-k="tilt" min="0" max="90" step="1" value="' + Math.round(effectiveTilt(cam)) + '">' +
        '<input type="number" inputmode="decimal" data-k="tilt" data-num="1" min="0" max="90" step="1" value="' + Math.round(effectiveTilt(cam)) + '">' +
        '<span class="unit">°</span></div></div>') +
      '<div class="two-col">' +
        '<label class="fld"><span>Resoluutio</span><select id="fRes">' + resOpts + '</select></label>' +
        '<label class="fld"><span>Tehonkulutus (W)</span><input type="number" inputmode="decimal" id="fPower" min="0" max="200" step="0.5" value="' + cam.power + '"></label>' +
      '</div>' +
      '<label class="fld"><span>Hinta € (alv 0 %, tyhjä = hinnaston oletus ' + fmt(project.pricing.camera[cam.type], 0) + ' €)</span>' +
        '<input type="number" inputmode="decimal" id="fPrice" min="0" step="1" value="' + (cam.price === null || cam.price === undefined ? '' : cam.price) + '"></label>' +
      '<div class="fld"><div class="fld-label"><span>Näkökentän väri</span></div><div class="swatches">' + sw + '</div></div>' +
      '<label class="fld"><span>Muistiinpanot (näkyvät raportissa)</span><textarea id="fNotes" maxlength="1000" placeholder="esim. Asennetaan räystään alle, valvoo pihatietä">' + esc(cam.notes || '') + '</textarea></label>' +
      '<div class="info-box" id="camInfo"></div>' +
      '<button class="btn primary full" id="bSim">Näytä miltä kuva näyttää</button>' +
      '<div class="btn-row wrap">' +
        '<button class="btn" id="bSaveModel">Tallenna kirjastoon</button>' +
        '<button class="btn" id="bDup">Monista</button>' +
        '<button class="btn danger" id="bDel">Poista</button>' +
      '</div>';

    const syncTilt = () => {
      sheetBody.querySelectorAll('input[data-k="tilt"]').forEach((i) => { i.value = Math.round(effectiveTilt(cam)); });
      const b = $('#bTiltAuto');
      if (b) b.textContent = cam.tiltAuto !== false ? 'automaattinen ✓' : 'aseta automaattiseksi';
    };

    $('#fModel').addEventListener('change', (e) => {
      const m = profile.catalog.find((x) => x.id === e.target.value);
      if (!m) {
        cam.model = '';
      } else {
        cam.model = m.name;
        cam.type = m.type;
        cam.resolution = m.resolution;
        cam.hfov = m.hfov;
        cam.range = m.range;
        cam.power = m.power;
        cam.price = m.price;
      }
      commit();
      buildCameraPanel(cam);
    });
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
      cam.model = '';
      cam.price = null;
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
    $('#fPrice').addEventListener('change', (e) => {
      const v = e.target.value.trim();
      cam.price = v === '' ? null : clamp(num(v, 0), 0, 1e6);
      commit();
      updateCameraInfo(cam);
    });
    $('#fNotes').addEventListener('input', (e) => { cam.notes = e.target.value.slice(0, 1000); });
    $('#fNotes').addEventListener('change', () => commit());
    sheetBody.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => {
      cam.color = b.dataset.color;
      sheetBody.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('active', x === b));
      commit();
    }));
    sheetBody.querySelectorAll('input[data-k="tilt"]').forEach((inp) => {
      inp.addEventListener('input', () => {
        cam.tiltAuto = false;
        const b = $('#bTiltAuto');
        if (b) b.textContent = 'aseta automaattiseksi';
      });
    });
    bindRangeFields(cam, () => {
      if (cam.tiltAuto !== false) syncTilt();
      updateCameraInfo(cam);
      requestRender();
    }, {
      angle: [0, 359], hfov: [10, 360], range: [1, 500], detectPct: [0, 100], mountHeight: [0.5, 15], tilt: [0, 90]
    });
    if ($('#bTiltAuto')) {
      $('#bTiltAuto').addEventListener('click', (e) => {
        e.preventDefault();
        cam.tiltAuto = true;
        cam.tilt = Math.round(optimalTilt(cam));
        syncTilt();
        commit();
        updateCameraInfo(cam);
      });
    }
    $('#bSim').addEventListener('click', () => showCameraView(cam));
    $('#bSaveModel').addEventListener('click', () => saveCameraToCatalog(cam));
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
    const g = camGeometry(cam);
    const wide = g.tilt >= 90;
    el.innerHTML =
      '<div class="kv"><span>Kantama / tunnistus</span><b>' + fmt(cam.range, 1) + ' m / ' + fmt(Rdet, 1) + ' m</b></div>' +
      '<div class="kv"><span>Pikselitiheys @ ' + fmt(Rdet, 0) + ' m</span><b class="' + cD.cls + '">' + (Number.isFinite(pdD) ? fmt(pdD, 0) + ' px/m · ' + cD.label : '–') + '</b></div>' +
      '<div class="kv"><span>Pikselitiheys @ ' + fmt(cam.range, 0) + ' m</span><b class="' + cR.cls + '">' + fmt(pdR, 0) + ' px/m · ' + cR.label + '</b></div>' +
      (wide ? '' :
        '<div class="kv"><span>Kallistus / pystykulma</span><b>' + fmt(g.tilt, 0) + '° / ' + fmt(g.vfov, 0) + '°</b></div>' +
        '<div class="kv"><span>Katve kameran alla</span><b>' + (g.near > 0.05 ? '0–' + fmt(g.near, 1) + ' m maassa, ' + fmt(g.nearHead, 1) + ' m pään korkeudella' : 'ei merkittävää') + '</b></div>') +
      (g.far < cam.range ? '<div class="bad" style="margin:4px 0">Kallistus rajaa näkyvyyden ' + fmt(g.far, 1) + ' metriin – pienennä kallistusta tai valitse automaattinen.</div>' : '') +
      '<div class="kv"><span>Bittinopeus</span><b>' + fmt(cameraBitrate(cam), 1) + ' Mbps</b></div>' +
      '<div class="kv"><span>Hinta (alv 0 %)</span><b>' + fmt(camPrice(cam), 0) + ' €' + (cam.price === null || cam.price === undefined ? ' (oletus)' : '') + '</b></div>' +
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
    const nvrModels = profile.catalog.filter((m) => m.kind === 'nvr');
    sheetBody.innerHTML =
      '<label class="fld"><span>Tuotemalli (tuotekirjasto)</span><select id="fModel"><option value="">— Omat arvot —</option>' +
        nvrModels.map((m) => '<option value="' + esc(m.id) + '"' + (n.model === m.name ? ' selected' : '') + '>' + esc(m.name) + ' · ' + fmt(m.price, 0) + ' €</option>').join('') + '</select></label>' +
      '<div class="two-col">' +
        '<label class="fld"><span>Nimi / tunnus</span><input type="text" id="fName" maxlength="40" value="' + esc(n.name) + '"></label>' +
        '<label class="fld"><span>Laitetyyppi</span><select id="fType">' + typeOpts + '</select></label>' +
      '</div>' +
      '<div class="two-col">' +
        '<label class="fld"><span>Portteja</span><input type="number" inputmode="numeric" id="fPorts" min="0" max="512" step="1" value="' + n.ports + '"></label>' +
        '<label class="fld"><span>PoE-budjetti (W, 0 = ei PoE)</span><input type="number" inputmode="decimal" id="fBudget" min="0" max="10000" step="1" value="' + n.poeBudget + '"></label>' +
      '</div>' +
      '<label class="fld"><span>Hinta € (alv 0 %, tyhjä = hinnaston oletus ' + fmt(project.pricing.nvr[n.type], 0) + ' €)</span><input type="number" inputmode="decimal" id="fPrice" min="0" step="1" value="' + (n.price === null || n.price === undefined ? '' : n.price) + '"></label>' +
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
    $('#fModel').addEventListener('change', (e) => {
      const m = profile.catalog.find((x) => x.id === e.target.value);
      if (!m) {
        n.model = '';
      } else {
        n.model = m.name;
        n.type = m.type;
        n.ports = m.ports;
        n.poeBudget = m.poeBudget;
        n.price = m.price;
      }
      commit();
      buildNvrPanel(n);
    });
    $('#fPrice').addEventListener('change', (e) => {
      const v = e.target.value.trim();
      n.price = v === '' ? null : clamp(num(v, 0), 0, 1e6);
      commit();
    });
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

  function buildZonePanel(z) {
    sheetTitle.textContent = 'Valvottava alue';
    sheetBody.innerHTML =
      '<label class="fld"><span>Alueen nimi</span><input type="text" id="fName" maxlength="60" value="' + esc(z.name) + '"></label>' +
      '<div class="info-box" id="zoneInfo"></div>' +
      '<div class="switch-row"><span>Näytä katvealueet punaisella</span><button class="switch' + (project.settings.showCoverage ? ' on' : '') + '" id="sCov" aria-label="Näytä katvealueet"></button></div>' +
      '<p class="small-muted">Punaisella näkyvät alueen osat, joita mikään kamera ei näe. Vedä pistekahvoja muokataksesi aluetta.</p>' +
      '<div class="btn-row"><button class="btn danger" id="bDel">Poista alue</button></div>';
    $('#fName').addEventListener('input', (e) => {
      z.name = e.target.value.slice(0, 60) || 'Alue';
      requestRender();
    });
    $('#fName').addEventListener('change', () => commit());
    $('#sCov').addEventListener('click', (e) => {
      project.settings.showCoverage = !project.settings.showCoverage;
      e.currentTarget.classList.toggle('on', project.settings.showCoverage);
      commit();
    });
    $('#bDel').addEventListener('click', () => deleteSelected());
    updateZoneInfo(z);
  }

  function updateZoneInfo(z) {
    const el = $('#zoneInfo');
    if (!el) return;
    const cov = zoneCoverage(z);
    if (!cov) {
      el.innerHTML = 'Alueen pinta-alaa ei voitu laskea.';
      return;
    }
    const cls = cov.pct >= 95 ? 'good' : cov.pct >= 80 ? 'warn' : 'bad';
    el.innerHTML =
      '<div class="kv"><span>Pinta-ala</span><b>' + fmt(cov.areaM2, 0) + ' m²</b></div>' +
      '<div class="kv"><span>Valvonnan peitto</span><b class="' + cls + '">' + fmt(cov.pct, 1) + ' %</b></div>' +
      '<div class="kv"><span>Tunnistusvyöhykkeen peitto</span><b>' + fmt(cov.detectPct, 1) + ' %</b></div>' +
      '<div class="kv"><span>Katvealue</span><b>' + fmt(cov.blindM2, 0) + ' m²</b></div>' +
      (scaleIsSet() ? '' : '<div class="warn" style="margin-top:6px">Mittakaava puuttuu – pinta-alat ovat arvioita.</div>');
  }

  function buildMarkerPanel(m) {
    sheetTitle.textContent = 'Merkintä';
    const sw = COLORS.map((c) =>
      '<button class="swatch' + (c.toLowerCase() === String(m.color).toLowerCase() ? ' active' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="Väri ' + c + '"></button>').join('');
    sheetBody.innerHTML =
      '<label class="fld"><span>Teksti</span><input type="text" id="fText" maxlength="80" value="' + esc(m.text) + '"></label>' +
      '<div class="fld"><div class="fld-label"><span>Väri</span></div><div class="swatches">' + sw + '</div></div>' +
      '<p class="small-muted">Merkinnät näkyvät kartalla, kuvaviennissä ja PDF-raportissa. Siirrä merkintää vetämällä.</p>' +
      '<div class="btn-row"><button class="btn danger" id="bDel">Poista merkintä</button></div>';
    $('#fText').addEventListener('input', (e) => {
      m.text = e.target.value.slice(0, 80) || 'Merkintä';
      requestRender();
    });
    $('#fText').addEventListener('change', () => commit());
    sheetBody.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => {
      m.color = b.dataset.color;
      sheetBody.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('active', x === b));
      commit();
    }));
    $('#bDel').addEventListener('click', () => deleteSelected());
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
    else if (selection.kind === 'zone') updateZoneInfo(obj);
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
    } else if (k === 'zone') {
      project.zones = project.zones.filter((z) => z !== obj);
      coverageCache.delete(obj.id);
    } else if (k === 'marker') {
      project.markers = project.markers.filter((m) => m !== obj);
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
    $('#modal').classList.toggle('wide', !!opts.wide);
    $('#modalTabs').innerHTML = opts.tabs || '';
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
    $('#modalTabs').innerHTML = '';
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
    outputFile(safeFileName(project.name) + '_' + dateStamp() + '.json', 'application/json', json, false);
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

  function renderPlanCanvas(withFooter, maxSideLimit, uiDivisor) {
    syncCableEnds();
    const limit = maxSideLimit || MAX_BG_SIDE;
    const b = contentBounds();
    const margin = bgData ? 0 : 40;
    const minX = b.minX - margin, minY = b.minY - margin;
    const wW = (b.maxX - b.minX) + margin * 2, wH = (b.maxY - b.minY) + margin * 2;
    let s = 1;
    const maxSide = Math.max(wW, wH);
    if (maxSide > limit) s = limit / maxSide;
    else if (maxSide < 1600) s = Math.min(3, Math.min(limit, 1600) / maxSide);
    const mapW = Math.round(wW * s), mapH = Math.round(wH * s);
    const uiScale = clamp(Math.max(mapW, mapH) / (uiDivisor || 1200), 1, 4);
    const footer = withFooter ? Math.round(112 * uiScale) : 0;
    const oc = document.createElement('canvas');
    oc.width = mapW;
    oc.height = mapH + footer;
    const oc2 = oc.getContext('2d');
    const ev = { zoom: s, ox: -minX * s, oy: -minY * s };
    const prevSel = selection;
    selection = null;
    try {
      drawScene(oc2, ev, mapW, mapH, 1, { export: true, uiScale });
    } finally {
      selection = prevSel;
    }
    if (withFooter) {
      const u = uiScale;
      const t = totals();
      const ov = overallCoverage();
      oc2.setTransform(1, 0, 0, 1, 0, 0);
      oc2.fillStyle = '#151c24';
      oc2.fillRect(0, mapH, mapW, footer);
      oc2.fillStyle = '#263241';
      oc2.fillRect(0, mapH, mapW, Math.max(2, Math.round(2 * u)));
      oc2.textAlign = 'left';
      oc2.textBaseline = 'alphabetic';
      oc2.fillStyle = '#f8fafc';
      oc2.font = '700 ' + Math.round(22 * u) + 'px system-ui, Roboto, sans-serif';
      oc2.fillText((project.name || 'Kamerasuunnitelma') + (project.customer.name ? ' – ' + project.customer.name : ''), 18 * u, mapH + 36 * u);
      oc2.font = Math.round(15 * u) + 'px system-ui, Roboto, sans-serif';
      oc2.fillStyle = '#cbd5e1';
      oc2.fillText('Kameroita ' + t.cameras + '  ·  NVR/kytkimiä ' + project.nvrs.length + '  ·  Kaapelia ' + fmt(t.cableTotal, 1) +
        ' m  ·  PoE-teho ' + fmt(t.power, 1) + ' W' + (ov ? '  ·  Valvonnan peitto ' + fmt(ov.pct, 0) + ' %' : ''), 18 * u, mapH + 64 * u);
      oc2.fillStyle = '#94a3b8';
      oc2.font = Math.round(13 * u) + 'px system-ui, Roboto, sans-serif';
      oc2.fillText('Mittakaava: ' + (scaleIsSet() ? fmt(project.scale.pxPerM, 3) + ' px/m' : 'ei asetettu (oletus ' + DEFAULT_PPM + ' px/m)') +
        '  ·  Esteet ' + (project.settings.obstacles ? 'huomioitu' : 'ei huomioitu') +
        (project.zones.length && project.settings.showCoverage ? '  ·  Punainen = katvealue' : '') +
        '  ·  ' + formatDateFi(dateStamp()) + '  ·  Kamerasuunnittelija', 18 * u, mapH + 90 * u);
    }
    return oc;
  }

  function exportPng() {
    let dataUrl;
    try {
      dataUrl = renderPlanCanvas(true).toDataURL('image/png');
    } catch (e) {
      toast('Kuvan luonti epäonnistui: ' + e.message, true);
      return;
    }
    const b64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
    outputFile(safeFileName(project.name) + '_' + dateStamp() + '.png', 'image/png', b64, true);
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
      'Kaapeli (m, sis. vara)', 'Väri', 'X (px)', 'Y (px)', 'Malli', 'Asennuskorkeus (m)', 'Hinta (€ alv 0)', 'Muistiinpanot']);
    project.cameras.forEach((c) => {
      const nvr = connectedNvrOfCamera(c.id);
      const cab = cablesOf(c.id).reduce((s, cb) => s + cableTotalM(cb), 0);
      const det = c.range * c.detectPct / 100;
      rows.push([c.name, (CAMERA_TYPES[c.type] || CAMERA_TYPES.bullet).label, resolutionOf(c.resolution).label,
        csvNum(c.hfov, 0), csvNum(c.angle, 0), csvNum(c.range, 1), csvNum(c.detectPct, 0), csvNum(det, 1),
        csvNum(pixelDensity(c, det), 0), csvNum(num(c.power, 0), 1), nvr ? nvr.name : '', csvNum(cab, 1), c.color,
        csvNum(c.x, 0), csvNum(c.y, 0), c.model || '', csvNum(c.mountHeight, 1), csvNum(camPrice(c), 2), c.notes || '']);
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
    const ov = overallCoverage();
    if (project.zones.length) {
      rows.push([]);
      rows.push(['VALVOTTAVAT ALUEET']);
      rows.push(['Alue', 'Pinta-ala (m²)', 'Peitto (%)', 'Tunnistusvyöhykkeen peitto (%)', 'Katvealue (m²)']);
      project.zones.forEach((z) => {
        const cov = zoneCoverage(z);
        if (cov) rows.push([z.name, csvNum(cov.areaM2, 0), csvNum(cov.pct, 1), csvNum(cov.detectPct, 1), csvNum(cov.blindM2, 0)]);
      });
      if (ov) rows.push(['Yhteensä', csvNum(ov.areaM2, 0), csvNum(ov.pct, 1), csvNum(ov.detectPct, 1), '']);
    }
    const st = storageCalc();
    rows.push([]);
    rows.push(['TALLENNUS']);
    rows.push(['Pakkaus', CODECS[project.recording.codec].label]);
    rows.push(['Kuvanopeus (kuvaa/s)', project.recording.fps]);
    rows.push(['Tallennustapa', project.recording.mode === 'motion' ? 'Liiketallennus (' + csvNum(project.recording.activityPct, 0) + ' %)' : 'Jatkuva']);
    rows.push(['Kokonaisbittinopeus (Mbps)', csvNum(st.totalMbps, 2)]);
    rows.push(['Tarve ' + project.recording.days + ' vrk (TB)', csvNum(st.needed, 2)]);
    rows.push(['Levytila', st.rec.text]);
    rows.push(['Tallennusaika (vrk)', Number.isFinite(st.daysAchieved) ? csvNum(st.daysAchieved, 0) : '']);
    const q = buildQuote();
    rows.push([]);
    rows.push(['TARJOUS', project.offer.number]);
    rows.push(['Asiakas', project.customer.name]);
    rows.push(['Kohde', project.customer.address]);
    rows.push(['Tuote / työ', 'Määrä', 'Yksikkö', 'á € (alv 0)', 'Yhteensä € (alv 0)', 'Työtä']);
    q.lines.forEach((l) => rows.push([l.desc, csvNum(l.qty, 2), l.unit, csvNum(l.price, 2), csvNum(l.total, 2), l.labor ? 'kyllä' : '']));
    rows.push(['Yhteensä (alv 0)', '', '', '', csvNum(q.subtotal, 2)]);
    if (q.discount > 0) rows.push(['Alennus ' + csvNum(project.pricing.discountPct, 1) + ' %', '', '', '', '-' + csvNum(q.discount, 2)]);
    rows.push(['ALV ' + csvNum(project.pricing.vatPct, 1) + ' %', '', '', '', csvNum(q.vat, 2)]);
    rows.push(['Yhteensä sis. alv', '', '', '', csvNum(q.gross, 2)]);
    if (project.pricing.household.enabled && q.household > 0) rows.push(['Kotitalousvähennysarvio', '', '', '', '-' + csvNum(q.household, 2)]);
    return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
  }

  function exportCsv() {
    outputFile(safeFileName(project.name) + '_laiteluettelo_' + dateStamp() + '.csv', 'text/csv', buildCsv(), false);
  }

  // ======================================================================
  // Yhteenveto, valikko, asetukset ja ohje
  // ======================================================================
  // ======================================================================
  // Profiili: myyjän tiedot, oletushinnasto ja tuotekirjasto (yhteinen kaikille projekteille)
  // ======================================================================
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function defaultProfile() {
    return {
      seller: { company: '', name: '', phone: '', email: '', businessId: '', address: '' },
      pricing: clone(DEFAULT_PRICING),
      catalog: clone(DEFAULT_CATALOG),
      terms: DEFAULT_TERMS
    };
  }

  function defaultOfferNumber() {
    const d = new Date();
    return 'T' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + String(Math.floor(Math.random() * 900) + 100);
  }

  function mergePricing(src) {
    const out = clone(DEFAULT_PRICING);
    if (!src || typeof src !== 'object') return out;
    Object.keys(out).forEach((k) => {
      if (typeof out[k] === 'number') {
        out[k] = clamp(num(src[k], out[k]), 0, 1e6);
      } else if (k === 'household') {
        const h = src.household || {};
        out.household = {
          enabled: h.enabled !== false,
          pct: clamp(num(h.pct, out.household.pct), 0, 100),
          selfRisk: clamp(num(h.selfRisk, out.household.selfRisk), 0, 1e5),
          max: clamp(num(h.max, out.household.max), 0, 1e6)
        };
      } else if (out[k] && typeof out[k] === 'object') {
        Object.keys(out[k]).forEach((kk) => {
          out[k][kk] = clamp(num(src[k] && src[k][kk], out[k][kk]), 0, 1e6);
        });
      }
    });
    return out;
  }

  function sanitizeCatalogItem(m) {
    if (!m || !m.name) return null;
    if (m.kind === 'nvr') {
      return {
        id: String(m.id || uid('cat')),
        kind: 'nvr',
        name: String(m.name).slice(0, 80),
        type: NVR_TYPES[m.type] ? m.type : 'nvr',
        ports: clamp(Math.round(num(m.ports, 8)), 0, 512),
        poeBudget: clamp(num(m.poeBudget, 0), 0, 10000),
        price: clamp(num(m.price, 0), 0, 1e6)
      };
    }
    const type = CAMERA_TYPES[m.type] ? m.type : 'bullet';
    return {
      id: String(m.id || uid('cat')),
      kind: 'camera',
      name: String(m.name).slice(0, 80),
      type,
      resolution: RESOLUTIONS.some((r) => r.id === m.resolution) ? m.resolution : '4MP',
      hfov: clamp(num(m.hfov, 90), 10, 360),
      range: clamp(num(m.range, 30), 1, 500),
      power: clamp(num(m.power, 6), 0, 200),
      price: clamp(num(m.price, 0), 0, 1e6)
    };
  }

  function loadProfile() {
    const raw = store.read('profile');
    if (!raw) return;
    try {
      const src = JSON.parse(raw);
      const p = defaultProfile();
      if (src.seller) {
        Object.keys(p.seller).forEach((k) => {
          if (typeof src.seller[k] === 'string') p.seller[k] = src.seller[k].slice(0, 200);
        });
      }
      p.pricing = mergePricing(src.pricing);
      if (Array.isArray(src.catalog)) p.catalog = src.catalog.map(sanitizeCatalogItem).filter(Boolean);
      if (typeof src.terms === 'string') p.terms = src.terms.slice(0, 4000);
      profile = p;
    } catch (e) {
      profile = defaultProfile();
    }
  }

  let profileTimer = null;
  function saveProfile() {
    clearTimeout(profileTimer);
    store.write('profile', JSON.stringify(profile));
  }

  function saveProfileSoon() {
    clearTimeout(profileTimer);
    profileTimer = setTimeout(saveProfile, 800);
  }

  // ======================================================================
  // Hinnat, tallennuslaskuri ja tarjouslaskelma
  // ======================================================================
  function camPrice(c) {
    return (c.price !== null && c.price !== undefined && Number.isFinite(c.price))
      ? c.price : num(project.pricing.camera[c.type], 0);
  }

  function nvrPrice(n) {
    return (n.price !== null && n.price !== undefined && Number.isFinite(n.price))
      ? n.price : num(project.pricing.nvr[n.type], 0);
  }

  function fmtEur(v) { return fmt(v, 2) + ' €'; }

  function fmtQty(q) {
    return Math.abs(q - Math.round(q)) < 1e-9 ? fmt(q, 0) : fmt(q, q * 10 % 1 === 0 ? 1 : 2);
  }

  function cameraBitrate(cam) {
    const r = project.recording;
    const base = BITRATES[cam.resolution] || 2.5;
    return base * (r.fps / 15) * (CODECS[r.codec] || CODECS.h265).f;
  }

  function recommendDisks(tbNeeded) {
    if (!(tbNeeded > 0)) return { total: 0, text: '–' };
    for (const s of HDD_SIZES) if (s >= tbNeeded) return { total: s, text: '1 × ' + s + ' TB' };
    const n = Math.ceil(tbNeeded / 20);
    return { total: n * 20, text: n + ' × 20 TB' };
  }

  function storageCalc() {
    const r = project.recording;
    const per = project.cameras.map((c) => ({ cam: c, mbps: cameraBitrate(c) }));
    const totalMbps = per.reduce((s, x) => s + x.mbps, 0);
    const duty = r.mode === 'motion' ? r.activityPct / 100 : 1;
    const tbPerDay = totalMbps * 1e6 / 8 * 86400 * duty / 1e12;
    const needed = tbPerDay * r.days * 1.1;
    const rec = r.hddTB > 0 ? { total: r.hddTB, text: fmt(r.hddTB, 0) + ' TB' } : recommendDisks(needed);
    const daysAchieved = tbPerDay > 0 ? rec.total / 1.1 / tbPerDay : Infinity;
    return { per, totalMbps, tbPerDay, needed, rec, daysAchieved, duty };
  }

  function buildQuote() {
    const pr = project.pricing;
    const lines = [];
    const add = (cat, desc, qty, unit, price, labor) => {
      if (!(qty > 0)) return;
      lines.push({ cat, desc, qty, unit, price, total: qty * price, labor: !!labor });
    };

    const camGroups = new Map();
    project.cameras.forEach((c) => {
      const t = CAMERA_TYPES[c.type] || CAMERA_TYPES.bullet;
      const desc = c.model || ('Valvontakamera ' + t.label + ', ' + resolutionOf(c.resolution).label);
      const price = camPrice(c);
      const key = desc + '|' + price;
      const g = camGroups.get(key) || { desc, price, qty: 0, names: [] };
      g.qty++;
      g.names.push(c.name);
      camGroups.set(key, g);
    });
    camGroups.forEach((g) => add('Laitteet', g.desc + ' (' + g.names.join(', ') + ')', g.qty, 'kpl', g.price, false));

    const nvrGroups = new Map();
    project.nvrs.forEach((n) => {
      const desc = n.model || NVR_TYPES[n.type].label;
      const price = nvrPrice(n);
      const key = desc + '|' + price;
      const g = nvrGroups.get(key) || { desc, price, qty: 0, names: [] };
      g.qty++;
      g.names.push(n.name);
      nvrGroups.set(key, g);
    });
    nvrGroups.forEach((g) => add('Laitteet', g.desc + ' (' + g.names.join(', ') + ')', g.qty, 'kpl', g.price, false));

    const st = storageCalc();
    if (project.cameras.length && st.rec.total > 0 && pr.hddPerTB > 0) {
      add('Laitteet', 'Tallennuslevy valvontakäyttöön, ' + st.rec.text + ' (n. ' + fmt(Math.min(st.daysAchieved, 9999), 0) + ' vrk tallennus)',
        st.rec.total, 'TB', pr.hddPerTB, false);
    }
    const t = totals();
    if (t.cableTotal > 0) add('Tarvikkeet', 'Asennuskaapeli Cat6 (sis. ' + fmt(project.settings.cableExtraPct, 0) + ' % varan)', Math.ceil(t.cableTotal), 'm', pr.cablePerM, false);
    if (project.cameras.length && pr.accessoryPerCamera > 0) add('Tarvikkeet', 'Kiinnikkeet, kytkentärasiat ja liittimet', project.cameras.length, 'kpl', pr.accessoryPerCamera, false);
    project.extras.forEach((e) => add(e.labor ? 'Työ' : 'Lisät', e.desc, e.qty, e.unit, e.price, e.labor));

    const hours = project.cameras.length * pr.laborPerCamera + project.nvrs.length * pr.laborPerNvr + t.cableTotal * pr.laborPerCableM;
    if (hours > 0) add('Työ', 'Asennustyö: kamerat, laitteet ja kaapelointi', Math.ceil(hours * 2) / 2, 'h', pr.laborRate, true);
    if (project.cameras.length && pr.setupHours > 0) add('Työ', 'Käyttöönotto, mobiilisovellus ja käyttöopastus', pr.setupHours, 'h', pr.laborRate, true);
    if (project.cameras.length && pr.travel > 0) add('Työ', 'Matkakulut', 1, 'erä', pr.travel, true);

    const subtotal = lines.reduce((s, l) => s + l.total, 0);
    const discount = subtotal * pr.discountPct / 100;
    const net = subtotal - discount;
    const vat = net * pr.vatPct / 100;
    const gross = net + vat;
    const laborNet = lines.filter((l) => l.labor).reduce((s, l) => s + l.total, 0) * (1 - pr.discountPct / 100);
    const laborGross = laborNet * (1 + pr.vatPct / 100);
    let household = 0;
    if (pr.household.enabled) {
      household = clamp(laborGross * pr.household.pct / 100 - pr.household.selfRisk, 0, pr.household.max);
    }
    return { lines, subtotal, discount, net, vat, gross, laborNet, laborGross, household, hours };
  }

  // ======================================================================
  // Valvottavien alueiden peitto ja katvealueet
  // ======================================================================
  function pointInPolygon(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function polygonCentroid(pts) {
    let x = 0, y = 0;
    pts.forEach((p) => { x += p.x; y += p.y; });
    return { x: x / pts.length, y: y / pts.length };
  }

  /** 0 = ei näy, 1 = näkyy kantamalla, 2 = näkyy tunnistusvyöhykkeellä */
  function visibility(cam, fov, x, y) {
    const dx = x - cam.x, dy = y - cam.y;
    const d = Math.hypot(dx, dy);
    if (d > fov.R + 1e-6 || d < fov.nearPx) return 0;
    let a = Math.atan2(dy, dx);
    while (a < fov.start) a += 2 * Math.PI;
    while (a >= fov.start + 2 * Math.PI) a -= 2 * Math.PI;
    if (!fov.full && a > fov.end) return 0;
    const A = fov.angles;
    let lo = 0, hi = A.length - 1;
    if (a <= A[0]) hi = 0;
    else if (a >= A[hi]) lo = hi;
    else {
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (A[mid] <= a) lo = mid; else hi = mid;
      }
    }
    const span = A[hi] - A[lo];
    const t = span > 1e-12 ? (a - A[lo]) / span : 0;
    const rd = fov.dists[lo] + (fov.dists[hi] - fov.dists[lo]) * t;
    if (d > rd + 1e-6) return 0;
    return d <= fov.Rdet ? 2 : 1;
  }

  function computeCoverage(z, p) {
    const pts = z.points;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((pt) => {
      minX = Math.min(minX, pt.x); minY = Math.min(minY, pt.y);
      maxX = Math.max(maxX, pt.x); maxY = Math.max(maxY, pt.y);
    });
    const w = maxX - minX, h = maxY - minY;
    if (!(w > 0) || !(h > 0)) return null;
    const cell = Math.max(w, h) / 140;
    const nx = Math.max(1, Math.ceil(w / cell)), ny = Math.max(1, Math.ceil(h / cell));
    const segs = wallSegments();
    const fovs = project.cameras.map((cam) => ({ cam, fov: getFov(cam, segs, p) }));
    // Suljetut esteet (rakennukset) eivät kuulu valvottavaan ulkoalueeseen
    const buildings = project.walls.filter((wl) => wl.closed && wl.points.length >= 3).map((wl) => wl.points);
    const cv = document.createElement('canvas');
    cv.width = nx;
    cv.height = ny;
    const cctx = cv.getContext('2d');
    const img = cctx.createImageData(nx, ny);
    const data = img.data;
    let inside = 0, covered = 0, detect = 0;
    for (let j = 0; j < ny; j++) {
      const y = minY + (j + 0.5) * cell;
      for (let i = 0; i < nx; i++) {
        const x = minX + (i + 0.5) * cell;
        if (!pointInPolygon(x, y, pts)) continue;
        let inBuilding = false;
        for (let b = 0; b < buildings.length && !inBuilding; b++) inBuilding = pointInPolygon(x, y, buildings[b]);
        if (inBuilding) continue;
        inside++;
        let best = 0;
        for (let f = 0; f < fovs.length && best < 2; f++) {
          const v = visibility(fovs[f].cam, fovs[f].fov, x, y);
          if (v > best) best = v;
        }
        if (best >= 1) covered++;
        if (best === 2) detect++;
        if (best === 0) {
          const o = (j * nx + i) * 4;
          data[o] = 239; data[o + 1] = 68; data[o + 2] = 68; data[o + 3] = 120;
        }
      }
    }
    cctx.putImageData(img, 0, 0);
    const cellM2 = (cell / p) * (cell / p);
    return {
      canvas: cv, minX, minY, cell, nx, ny,
      pct: inside ? covered / inside * 100 : 0,
      detectPct: inside ? detect / inside * 100 : 0,
      areaM2: inside * cellM2,
      blindM2: (inside - covered) * cellM2
    };
  }

  function zoneCoverage(z) {
    const p = ppm();
    const key = z.points.map((pt) => pt.x.toFixed(1) + ',' + pt.y.toFixed(1)).join(' ') + '#' +
      project.cameras.map((c) => fovKey(c, p)).join(';');
    const cached = coverageCache.get(z.id);
    if (cached && (cached.key === key || (gesture && gesture.type === 'drag'))) return cached.res;
    const res = computeCoverage(z, p);
    coverageCache.set(z.id, { key, res });
    return res;
  }

  function overallCoverage() {
    let area = 0, cov = 0, det = 0;
    project.zones.forEach((z) => {
      const c = zoneCoverage(z);
      if (!c) return;
      area += c.areaM2;
      cov += c.areaM2 * c.pct / 100;
      det += c.areaM2 * c.detectPct / 100;
    });
    return area > 0 ? { pct: cov / area * 100, detectPct: det / area * 100, areaM2: area } : null;
  }

  // ======================================================================
  // Kameranäkymän simulaatio (DORI-havainnollistus asiakkaalle)
  // ======================================================================
  const simRefs = {};

  function simReference(thermal) {
    const key = thermal ? 'thermal' : 'normal';
    if (simRefs[key]) return simRefs[key];
    const S = 240;
    const cv = document.createElement('canvas');
    cv.width = Math.round(SIM_W_M * S);
    cv.height = Math.round(SIM_H_M * S);
    const c = cv.getContext('2d');
    const X = (m) => m * S;
    const Y = (m) => cv.height - m * S;
    const rect = (x1, y1, x2, y2, col) => { c.fillStyle = col; c.fillRect(X(x1), Y(y2), X(x2) - X(x1), Y(y1) - Y(y2)); };
    const ell = (cx, cy, rx, ry, col) => { c.beginPath(); c.ellipse(X(cx), Y(cy), rx * S, ry * S, 0, 0, Math.PI * 2); c.fillStyle = col; c.fill(); };
    const T = thermal;

    // Tausta: seinä ja maa
    const bg = c.createLinearGradient(0, 0, 0, cv.height);
    bg.addColorStop(0, T ? '#1a1a1c' : '#d9dee3');
    bg.addColorStop(1, T ? '#242428' : '#b9c2ca');
    c.fillStyle = bg;
    c.fillRect(0, 0, cv.width, cv.height);
    if (!T) {
      c.strokeStyle = 'rgba(90,100,110,0.25)';
      c.lineWidth = 2;
      for (let m = 0.2; m < SIM_H_M; m += 0.16) { c.beginPath(); c.moveTo(0, Y(m)); c.lineTo(cv.width, Y(m)); c.stroke(); }
    }
    // Ikkuna
    rect(1.38, 1.05, 2.12, 1.85, T ? '#2c2c30' : '#e7ebef');
    rect(1.42, 1.09, 2.08, 1.81, T ? '#202024' : '#5d7d99');
    rect(1.74, 1.09, 1.76, 1.81, T ? '#2c2c30' : '#e7ebef');
    rect(0, 0, SIM_W_M, 0.12, T ? '#2e2e33' : '#5a6068');

    // Auto takaa
    c.fillStyle = T ? '#3b3b40' : '#1f2937';
    c.beginPath();
    c.moveTo(X(1.85), Y(0.14)); c.lineTo(X(2.95), Y(0.14)); c.lineTo(X(2.95), Y(1.0));
    c.lineTo(X(2.82), Y(1.38)); c.lineTo(X(1.98), Y(1.38)); c.lineTo(X(1.85), Y(1.0)); c.closePath();
    c.fill();
    c.fillStyle = T ? '#303035' : '#7c8fa3';
    c.beginPath();
    c.moveTo(X(1.93), Y(1.02)); c.lineTo(X(2.87), Y(1.02)); c.lineTo(X(2.78), Y(1.32)); c.lineTo(X(2.02), Y(1.32)); c.closePath();
    c.fill();
    rect(1.87, 0.74, 2.07, 0.86, T ? '#6a6a6e' : '#dc2626');
    rect(2.73, 0.74, 2.93, 0.86, T ? '#6a6a6e' : '#dc2626');
    rect(1.85, 0.14, 2.95, 0.34, T ? '#333338' : '#111827');
    if (T) ell(2.05, 0.2, 0.06, 0.04, '#d6d6d6');
    // Rekisterikilpi (EU, 520 × 118 mm)
    const px1 = 2.14, py1 = 0.44, pw = 0.52, ph = 0.118;
    if (T) {
      rect(px1, py1, px1 + pw, py1 + ph, '#3e3e43');
    } else {
      rect(px1 - 0.006, py1 - 0.006, px1 + pw + 0.006, py1 + ph + 0.006, '#111111');
      rect(px1, py1, px1 + pw, py1 + ph, '#f8fafc');
      rect(px1, py1, px1 + 0.045, py1 + ph, '#1d4ed8');
      c.fillStyle = '#ffffff';
      c.font = '700 ' + Math.round(0.026 * S) + 'px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('FIN', X(px1 + 0.0225), Y(py1 + 0.03));
      c.fillStyle = '#111111';
      c.font = '700 ' + Math.round(0.085 * S) + 'px "Arial Narrow", Arial, sans-serif';
      c.fillText('ABC-123', X(px1 + 0.045 + (pw - 0.045) / 2), Y(py1 + ph / 2) + 1);
    }

    // Henkilö (pituus n. 1,8 m)
    const skin = T ? '#ffffff' : '#e3b18f';
    const jacket = T ? '#d0d0d0' : '#c2410c';
    const jacketDark = T ? '#c4c4c4' : '#9a3412';
    const jeans = T ? '#b8b8b8' : '#2f4a75';
    rect(0.61, 0.0, 0.745, 0.07, T ? '#8a8a8a' : '#111111');
    rect(0.755, 0.0, 0.89, 0.07, T ? '#8a8a8a' : '#111111');
    rect(0.63, 0.06, 0.745, 0.9, jeans);
    rect(0.755, 0.06, 0.87, 0.9, jeans);
    rect(0.45, 0.82, 0.545, 1.42, jacketDark);
    rect(0.955, 0.82, 1.05, 1.42, jacketDark);
    ell(0.497, 0.8, 0.045, 0.05, skin);
    ell(1.003, 0.8, 0.045, 0.05, skin);
    c.fillStyle = jacket;
    c.beginPath();
    c.moveTo(X(0.54), Y(0.85)); c.lineTo(X(0.96), Y(0.85)); c.lineTo(X(0.97), Y(1.42));
    c.quadraticCurveTo(X(0.96), Y(1.5), X(0.86), Y(1.51));
    c.lineTo(X(0.64), Y(1.51)); c.quadraticCurveTo(X(0.54), Y(1.5), X(0.53), Y(1.42)); c.closePath();
    c.fill();
    if (!T) {
      c.strokeStyle = '#e5e7eb'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(X(0.75), Y(0.86)); c.lineTo(X(0.75), Y(1.48)); c.stroke();
      rect(0.81, 1.3, 0.9, 1.36, '#f8fafc');
    }
    rect(0.715, 1.47, 0.785, 1.56, skin);
    // Pää
    ell(0.75, 1.705, 0.093, 0.088, T ? '#bdbdbd' : '#3b2a1e');
    ell(0.662, 1.655, 0.016, 0.026, skin);
    ell(0.838, 1.655, 0.016, 0.026, skin);
    ell(0.75, 1.65, 0.08, 0.1, skin);
    if (!T) {
      c.fillStyle = '#3b2a1e';
      c.beginPath(); c.ellipse(X(0.75), Y(1.74), 0.082 * S, 0.035 * S, 0, Math.PI, 0); c.fill();
      ell(0.722, 1.675, 0.015, 0.007, '#ffffff');
      ell(0.778, 1.675, 0.015, 0.007, '#ffffff');
      ell(0.724, 1.675, 0.0065, 0.0065, '#3f2a1a');
      ell(0.776, 1.675, 0.0065, 0.0065, '#3f2a1a');
      c.strokeStyle = '#3b2a1e'; c.lineWidth = Math.max(2, 0.006 * S);
      c.beginPath(); c.moveTo(X(0.705), Y(1.693)); c.lineTo(X(0.738), Y(1.697)); c.stroke();
      c.beginPath(); c.moveTo(X(0.762), Y(1.697)); c.lineTo(X(0.795), Y(1.693)); c.stroke();
      c.strokeStyle = '#b07a5a'; c.lineWidth = Math.max(2, 0.005 * S);
      c.beginPath(); c.moveTo(X(0.75), Y(1.665)); c.lineTo(X(0.756), Y(1.628)); c.lineTo(X(0.746), Y(1.624)); c.stroke();
      c.strokeStyle = '#9b3d3d'; c.lineWidth = Math.max(2, 0.007 * S);
      c.beginPath(); c.moveTo(X(0.728), Y(1.6)); c.quadraticCurveTo(X(0.75), Y(1.592), X(0.772), Y(1.6)); c.stroke();
    }
    simRefs[key] = cv;
    return cv;
  }

  function renderSim(ctx2, W, H, pd, thermal) {
    const ref = simReference(thermal);
    const tw = clamp(Math.round(SIM_W_M * pd), 2, ref.width);
    const th = clamp(Math.round(SIM_H_M * pd), 2, ref.height);
    const small = document.createElement('canvas');
    small.width = tw;
    small.height = th;
    const sc = small.getContext('2d');
    sc.imageSmoothingEnabled = true;
    sc.imageSmoothingQuality = 'high';
    sc.drawImage(ref, 0, 0, tw, th);
    ctx2.imageSmoothingEnabled = false;
    ctx2.clearRect(0, 0, W, H);
    ctx2.drawImage(small, 0, 0, W, H);
  }

  function simImageDataUrl(cam, d, outW) {
    const W = outW || 480;
    const H = Math.round(W * SIM_H_M / SIM_W_M);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    renderSim(cv.getContext('2d'), W, H, pixelDensity(cam, Math.max(0.5, d)), cam.type === 'thermal');
    return cv.toDataURL('image/png');
  }

  function showCameraView(cam) {
    const t = CAMERA_TYPES[cam.type] || CAMERA_TYPES.bullet;
    const maxD = Math.max(5, Math.ceil(cam.range * 1.25));
    const startD = clamp(Math.round(cam.range * cam.detectPct / 100 * 2) / 2 || cam.range / 2, 1, maxD);
    const dori = [['D', 'Havaitseminen', 25], ['O', 'Tarkkailu', 62.5], ['R', 'Tunnistaminen', 125], ['I', 'Yksilöinti', 250]];
    openModal({
      title: 'Kameran näkymä – ' + cam.name,
      wide: true,
      html:
        '<p class="sim-sub">' + esc(cam.model || t.label) + ' · ' + esc(resolutionOf(cam.resolution).label) + ' · HFoV ' + fmt(cam.hfov, 0) + '°</p>' +
        '<div class="sim-wrap"><canvas id="simCanvas"></canvas><div id="simBadge" class="sim-badge"></div></div>' +
        '<div class="fld" style="margin-top:12px"><div class="fld-label"><span>Kohteen etäisyys kamerasta</span><b id="simDistLabel"></b></div>' +
        '<input type="range" id="simDist" min="1" max="' + maxD + '" step="0.5" value="' + startD + '" style="width:100%"></div>' +
        '<div class="dori-scale" id="simScale">' + dori.map((x) => '<div data-min="' + x[2] + '"><b>' + x[0] + ' · ' + x[1] + '</b>≥ ' + fmt(x[2], 0) + ' px/m</div>').join('') + '</div>' +
        '<div class="info-box" id="simInfo"></div>' +
        '<p class="small-muted">Simulaatio on suuntaa-antava ja perustuu pikselitiheyteen (IEC 62676-4 / DORI). Valaistus, optiikka, pakkaus, sää ja pimeänäkö vaikuttavat todelliseen kuvanlaatuun.' +
        (cam.type === 'thermal' ? ' Lämpökamera havaitsee lämpöä – kasvoja tai rekisterikilpiä ei voi tunnistaa.' : '') + '</p>',
      buttons: [{ label: 'Sulje', cls: 'primary' }],
      onOpen: () => {
        const cvs = $('#simCanvas');
        const slider = $('#simDist');
        const draw = () => {
          const d = num(slider.value, startD);
          const rect = cvs.getBoundingClientRect();
          const W = Math.max(200, Math.round(rect.width * (window.devicePixelRatio || 1)));
          const H = Math.round(W * SIM_H_M / SIM_W_M);
          cvs.width = W;
          cvs.height = H;
          const pd = pixelDensity(cam, d);
          renderSim(cvs.getContext('2d'), W, H, pd, cam.type === 'thermal');
          const cls = doriClass(pd);
          const badge = $('#simBadge');
          badge.className = 'sim-badge ' + cls.cls;
          badge.textContent = fmt(pd, 0) + ' px/m · ' + cls.label;
          $('#simDistLabel').textContent = fmt(d, 1) + ' m';
          $('#simScale').querySelectorAll('div').forEach((el) => el.classList.toggle('on', pd >= num(el.dataset.min, 0)));
          const g = camGeometry(cam);
          const out = d > cam.range;
          const blind = d < g.near;
          $('#simInfo').innerHTML =
            '<div class="kv"><span>Henkilön (1,8 m) korkeus kuvassa</span><b>' + fmt(1.8 * pd, 0) + ' px</b></div>' +
            '<div class="kv"><span>Kasvojen leveys kuvassa</span><b>' + fmt(0.16 * pd, 0) + ' px</b></div>' +
            '<div class="kv"><span>Rekisterikilven leveys kuvassa</span><b>' + fmt(0.52 * pd, 0) + ' px</b></div>' +
            '<div class="kv"><span>Kuvan leveys tällä etäisyydellä</span><b>' + fmt(resolutionOf(cam.resolution).h / pd, 1) + ' m</b></div>' +
            (out ? '<div class="bad" style="margin-top:6px">Etäisyys ylittää kameralle määritetyn kantaman (' + fmt(cam.range, 1) + ' m).</div>' : '') +
            (blind ? '<div class="warn" style="margin-top:6px">Kohde on kameran alla olevalla katvealueella (alle ' + fmt(g.near, 1) + ' m).</div>' : '');
        };
        slider.addEventListener('input', draw);
        setTimeout(draw, 20);
      }
    });
  }

  // ======================================================================
  // Esitystila asiakkaalle
  // ======================================================================
  function setPresenting(on) {
    presenting = !!on;
    document.body.classList.toggle('present', presenting);
    if (presenting) {
      draft = null;
      scaleDraft = null;
      selection = null;
      closeSheet();
      setTool('select');
      hideEmpty();
      updateLegend();
      toast('Esitystila: napauta kameraa nähdäksesi kuvan tarkkuuden.');
    }
    updatePresentCoverageButton();
    updateHint();
    setTimeout(() => { resizeCanvas(); fitView(); }, 60);
  }

  function updatePresentCoverageButton() {
    const b = $('#btnPresentCoverage');
    if (!b) return;
    b.classList.toggle('off', !project.settings.showCoverage);
    b.textContent = project.settings.showCoverage ? 'Katvealueet: näkyy' : 'Katvealueet: piilossa';
    b.style.display = project.zones.length ? '' : 'none';
  }

  function updateLegend() {
    const el = $('#legend');
    if (!el || !presenting) return;
    const t = totals();
    const ov = overallCoverage();
    const st = storageCalc();
    const camRows = project.cameras.map((c) => {
      const ty = CAMERA_TYPES[c.type] || CAMERA_TYPES.bullet;
      return '<div class="lg-row"><span class="dot" style="background:' + c.color + '"></span>' + esc(c.name) +
        '<small>' + esc(ty.label) + ' · ' + esc(resolutionOf(c.resolution).id) + '</small></div>';
    }).join('');
    const zoneRows = project.zones.map((z) => {
      const cov = zoneCoverage(z);
      return '<div class="lg-row"><span class="lg-zone"></span>' + esc(z.name) + '<small>peitto ' + fmt(cov ? cov.pct : 0, 0) + ' %</small></div>';
    }).join('');
    el.innerHTML =
      '<div class="lg-head" id="lgHead"><b>' + esc(project.name) + '</b>' +
      (project.customer.name ? '<span>' + esc(project.customer.name) + (project.customer.address ? ', ' + esc(project.customer.address) : '') + '</span>' : '') + '</div>' +
      '<div class="lg-body">' + camRows + zoneRows +
      '<div class="lg-sum">' + t.cameras + ' kameraa' +
      (ov ? ' · valvonnan peitto ' + fmt(ov.pct, 0) + ' %' : '') +
      (t.cameras ? ' · tallennus n. ' + fmt(Math.min(st.daysAchieved, 9999), 0) + ' vrk' : '') + '</div></div>';
    $('#lgHead').addEventListener('click', () => el.classList.toggle('collapsed'));
  }

  // ======================================================================
  // Tiedostojen tallennus tai jakaminen
  // ======================================================================
  function shareFile(name, mime, content, isBase64) {
    try {
      if (isBase64) bridge.shareBase64(name, mime, content);
      else bridge.shareText(name, mime, content);
    } catch (e) {
      toast('Jakaminen epäonnistui: ' + e.message, true);
    }
  }

  function outputFile(name, mime, content, isBase64) {
    if (!(bridge && bridge.shareText)) {
      saveFile(name, mime, content, isBase64);
      return;
    }
    openModal({
      title: 'Tiedosto valmis',
      html: '<p><b>' + esc(name) + '</b></p><p>Tallennetaanko tiedosto laitteeseen vai jaetaanko se suoraan esimerkiksi sähköpostiin, WhatsAppiin tai Driveen?</p>',
      buttons: [
        { label: 'Peruuta' },
        { label: 'Jaa…', onClick: () => shareFile(name, mime, content, isBase64) },
        { label: 'Tallenna', cls: 'primary', onClick: () => saveFile(name, mime, content, isBase64) }
      ]
    });
  }

  function switchModal(fn) {
    closeModal();
    setTimeout(fn, 40);
  }

  // ======================================================================
  // Projektinäkymä: yhteenveto, tallennus, tarjous ja asiakas
  // ======================================================================
  let hubTab = 'summary';

  function showSummary() { openHub('summary'); }

  function openHub(tab) {
    if (tab) hubTab = tab;
    syncCableEnds();
    const tabs = [['summary', 'Yhteenveto'], ['storage', 'Tallennus'], ['quote', 'Tarjous'], ['customer', 'Asiakas']];
    openModal({
      title: project.name || 'Projekti',
      wide: true,
      tabs: '<div class="tabs">' + tabs.map((x) => '<button class="tab' + (x[0] === hubTab ? ' active' : '') + '" data-tab="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>',
      html: '<div id="hubBody"></div>',
      buttons: [
        { label: 'PDF-raportti', onClick: () => { setTimeout(printReport, 60); } },
        { label: 'Sulje', cls: 'primary' }
      ],
      onOpen: () => {
        $('#modalTabs').querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
          hubTab = b.dataset.tab;
          $('#modalTabs').querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
          renderHubTab();
          modalBody.scrollTop = 0;
        }));
        renderHubTab();
      }
    });
  }

  function renderHubTab() {
    const el = $('#hubBody');
    if (!el) return;
    const fn = { summary: renderSummaryTab, storage: renderStorageTab, quote: renderQuoteTab, customer: renderCustomerTab }[hubTab] || renderSummaryTab;
    fn(el);
  }

  function renderSummaryTab(el) {
    const t = totals();
    const q = buildQuote();
    const st = storageCalc();
    const ov = overallCoverage();
    const byType = TYPE_ORDER.map((ty) => ({ ty, n: project.cameras.filter((c) => c.type === ty).length })).filter((x) => x.n > 0);
    const camRows = project.cameras.map((c) => {
      const nvr = connectedNvrOfCamera(c.id);
      const cab = cablesOf(c.id).reduce((s, cb) => s + cableTotalM(cb), 0);
      const det = c.range * c.detectPct / 100;
      const dc = doriClass(pixelDensity(c, det));
      return '<tr><td><span class="dot" style="background:' + c.color + '"></span>' + esc(c.name) + '</td>' +
        '<td>' + esc(c.model || (CAMERA_TYPES[c.type] || CAMERA_TYPES.bullet).label) + '</td>' +
        '<td>' + esc(resolutionOf(c.resolution).id) + '</td>' +
        '<td class="num">' + fmt(c.hfov, 0) + '°</td>' +
        '<td class="num">' + fmt(c.range, 1) + ' m</td>' +
        '<td class="' + dc.cls + '">' + esc(dc.label) + '</td>' +
        '<td class="num">' + fmt(num(c.power, 0), 1) + ' W</td>' +
        '<td>' + (nvr ? esc(nvr.name) : '–') + '</td>' +
        '<td class="num">' + (cab ? fmt(cab, 1) + ' m' : '–') + '</td></tr>';
    }).join('');
    const nvrRows = project.nvrs.map((n) => {
      const cams = camerasOfNvr(n.id);
      const load = cams.reduce((s, c) => s + num(c.power, 0), 0);
      const over = n.poeBudget > 0 && load > n.poeBudget;
      return '<tr><td>' + esc(n.name) + '</td><td>' + esc(n.model || NVR_TYPES[n.type].label) + '</td>' +
        '<td class="num">' + cablesOf(n.id).length + (n.ports ? ' / ' + n.ports : '') + '</td>' +
        '<td class="num" style="' + (over ? 'color:#f87171' : '') + '">' + fmt(load, 1) + (n.poeBudget ? ' / ' + fmt(n.poeBudget, 0) : '') + ' W</td></tr>';
    }).join('');
    const zoneRows = project.zones.map((z) => {
      const cov = zoneCoverage(z);
      if (!cov) return '';
      return '<tr><td>' + esc(z.name) + '</td><td class="num">' + fmt(cov.areaM2, 0) + ' m²</td><td class="num ' + (cov.pct >= 95 ? 'good' : cov.pct >= 80 ? 'warn' : 'bad') + '">' + fmt(cov.pct, 0) + ' %</td>' +
        '<td class="num">' + fmt(cov.detectPct, 0) + ' %</td><td class="num">' + fmt(cov.blindM2, 0) + ' m²</td></tr>';
    }).join('');
    const unconnected = project.cameras.filter((c) => cablesOf(c.id).length === 0).length;
    el.innerHTML =
      '<div class="stat-grid">' +
        '<div class="stat"><div class="v">' + t.cameras + '</div><div class="l">kameraa</div></div>' +
        '<div class="stat"><div class="v">' + (ov ? fmt(ov.pct, 0) + ' %' : '–') + '</div><div class="l">valvonnan peitto</div></div>' +
        '<div class="stat"><div class="v">' + (t.cameras ? fmt(Math.min(st.daysAchieved, 9999), 0) : '–') + '</div><div class="l">vrk tallennus</div></div>' +
        '<div class="stat"><div class="v">' + fmt(t.cableTotal, 0) + '</div><div class="l">m kaapelia</div></div>' +
        '<div class="stat"><div class="v">' + fmt(t.power, 0) + '</div><div class="l">W PoE</div></div>' +
        '<div class="stat"><div class="v">' + fmt(q.gross, 0) + '</div><div class="l">€ sis. alv</div></div>' +
      '</div>' +
      '<div class="info-box">' +
        (byType.length ? byType.map((x) => '<div class="kv"><span>' + CAMERA_TYPES[x.ty].label + '</span><b>' + x.n + ' kpl</b></div>').join('') : '<div>Ei kameroita.</div>') +
        '<div class="kv"><span>NVR / kytkimiä</span><b>' + project.nvrs.length + ' kpl</b></div>' +
        '<div class="kv"><span>Kaapelireittejä</span><b>' + t.cables + ' kpl</b></div>' +
        '<div class="kv"><span>Kaapelia mitattu / varalla</span><b>' + fmt(t.cableRaw, 1) + ' / ' + fmt(t.cableTotal, 1) + ' m</b></div>' +
        '<div class="kv"><span>PoE-tehonkulutus</span><b>' + fmt(t.power, 1) + ' W</b></div>' +
        '<div class="kv"><span>Mittakaava</span><b class="' + (scaleIsSet() ? '' : 'warn') + '">' + (scaleIsSet() ? fmt(project.scale.pxPerM, 2) + ' px/m' : 'ei asetettu') + '</b></div>' +
        (unconnected ? '<div class="warn" style="margin-top:6px">' + unconnected + ' kameraa ilman kaapelia.</div>' : '') +
        (!project.zones.length ? '<div class="small-muted" style="margin:6px 0 0">Vinkki: piirrä Alue-työkalulla valvottava alue, niin sovellus laskee peittoprosentin ja näyttää katvealueet.</div>' : '') +
      '</div>' +
      (zoneRows ? '<h4>Valvottavat alueet</h4><div class="table-wrap"><table class="list"><thead><tr><th>Alue</th><th class="num">Pinta-ala</th><th class="num">Peitto</th><th class="num">Tunnistus</th><th class="num">Katve</th></tr></thead><tbody>' + zoneRows + '</tbody></table></div>' : '') +
      (camRows ? '<h4>Kamerat</h4><div class="table-wrap"><table class="list"><thead><tr><th>Tunnus</th><th>Malli</th><th>Res.</th><th class="num">HFoV</th><th class="num">Kantama</th><th>DORI tunnistusvyöh.</th><th class="num">Teho</th><th>NVR</th><th class="num">Kaapeli</th></tr></thead><tbody>' + camRows + '</tbody></table></div>' : '') +
      (nvrRows ? '<h4>NVR / kytkimet</h4><div class="table-wrap"><table class="list"><thead><tr><th>Tunnus</th><th>Malli</th><th class="num">Portit</th><th class="num">PoE</th></tr></thead><tbody>' + nvrRows + '</tbody></table></div>' : '') +
      '<div class="btn-row wrap"><button class="btn" id="hCsv">Vie CSV</button><button class="btn" id="hPng">Vie PNG</button><button class="btn" id="hPresent">Esitystila</button></div>';
    $('#hCsv').addEventListener('click', () => switchModal(exportCsv));
    $('#hPng').addEventListener('click', () => switchModal(exportPng));
    $('#hPresent').addEventListener('click', () => switchModal(() => setPresenting(true)));
  }

  function renderStorageTab(el) {
    const r = project.recording;
    const st = storageCalc();
    const codecOpts = Object.keys(CODECS).map((k) => '<option value="' + k + '"' + (r.codec === k ? ' selected' : '') + '>' + CODECS[k].label + '</option>').join('');
    const fpsOpts = [5, 8, 10, 12, 15, 20, 25, 30].map((f) => '<option value="' + f + '"' + (r.fps === f ? ' selected' : '') + '>' + f + ' kuvaa/s</option>').join('');
    const rows = st.per.map((x) => '<tr><td><span class="dot" style="background:' + x.cam.color + '"></span>' + esc(x.cam.name) + '</td><td>' + esc(resolutionOf(x.cam.resolution).id) + '</td>' +
      '<td class="num">' + fmt(x.mbps, 2) + ' Mbps</td><td class="num">' + fmt(x.mbps * 1e6 / 8 * 86400 * st.duty / 1e9, 1) + ' GB</td></tr>').join('');
    const short = st.daysAchieved < r.days * 0.98;
    el.innerHTML =
      '<div class="two-col">' +
        '<label class="fld"><span>Pakkaus (koodekki)</span><select id="rCodec">' + codecOpts + '</select></label>' +
        '<label class="fld"><span>Kuvanopeus</span><select id="rFps">' + fpsOpts + '</select></label>' +
        '<label class="fld"><span>Tallennustapa</span><select id="rMode"><option value="continuous"' + (r.mode === 'continuous' ? ' selected' : '') + '>Jatkuva tallennus</option><option value="motion"' + (r.mode === 'motion' ? ' selected' : '') + '>Liiketallennus</option></select></label>' +
        '<label class="fld"><span>Liikettä (% ajasta)</span><input type="number" inputmode="decimal" id="rAct" min="1" max="100" value="' + r.activityPct + '"' + (r.mode === 'motion' ? '' : ' disabled') + '></label>' +
        '<label class="fld"><span>Säilytysaika (vrk)</span><input type="number" inputmode="numeric" id="rDays" min="1" max="3650" value="' + r.days + '"></label>' +
        '<label class="fld"><span>Levytila (TB, 0 = automaattinen)</span><input type="number" inputmode="decimal" id="rHdd" min="0" step="1" value="' + r.hddTB + '"></label>' +
      '</div>' +
      '<div class="stat-grid">' +
        '<div class="stat"><div class="v">' + fmt(st.totalMbps, 1) + '</div><div class="l">Mbps yhteensä</div></div>' +
        '<div class="stat"><div class="v">' + fmt(st.needed, 1) + '</div><div class="l">TB tarve</div></div>' +
        '<div class="stat"><div class="v">' + (project.cameras.length ? fmt(Math.min(st.daysAchieved, 9999), 0) : '–') + '</div><div class="l">vrk levyllä</div></div>' +
      '</div>' +
      '<div class="info-box">' +
        '<div class="kv"><span>Tallennus vuorokaudessa</span><b>' + fmt(st.tbPerDay * 1000, 0) + ' GB</b></div>' +
        '<div class="kv"><span>Tarve ' + r.days + ' vrk (sis. 10 % varaus)</span><b>' + fmt(st.needed, 2) + ' TB</b></div>' +
        '<div class="kv"><span>' + (r.hddTB > 0 ? 'Valittu levytila' : 'Suositeltu levytila') + '</span><b>' + esc(st.rec.text) + '</b></div>' +
        '<div class="kv"><span>Kaista NVR:lle</span><b>' + fmt(st.totalMbps, 1) + ' Mbps</b></div>' +
        (short ? '<div class="bad" style="margin-top:6px">Valittu levytila ei riitä ' + r.days + ' vrk tallennukseen.</div>' : '') +
      '</div>' +
      (rows ? '<div class="table-wrap"><table class="list"><thead><tr><th>Kamera</th><th>Res.</th><th class="num">Bittinopeus</th><th class="num">Per vrk</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '') +
      '<p class="small-muted">Bittinopeudet ovat tyypillisiä arvioita (H.265, 15 kuvaa/s, normaali liike). Vilkas kohde, yökuva ja sade voivat kasvattaa tarvetta.</p>';
    const apply = () => {
      r.codec = CODECS[$('#rCodec').value] ? $('#rCodec').value : 'h265';
      r.fps = clamp(Math.round(num($('#rFps').value, 15)), 1, 60);
      r.mode = $('#rMode').value === 'motion' ? 'motion' : 'continuous';
      r.activityPct = clamp(num($('#rAct').value, r.activityPct), 1, 100);
      r.days = clamp(Math.round(num($('#rDays').value, r.days)), 1, 3650);
      r.hddTB = clamp(num($('#rHdd').value, 0), 0, 10000);
      commit();
      renderHubTab();
    };
    ['#rCodec', '#rFps', '#rMode', '#rAct', '#rDays', '#rHdd'].forEach((id) => $(id).addEventListener('change', apply));
  }

  function renderQuoteTab(el) {
    const q = buildQuote();
    const pr = project.pricing;
    const rows = q.lines.map((l) => '<tr><td style="white-space:normal">' + esc(l.desc) + (l.labor ? ' <span class="tag">työ</span>' : '') + '</td>' +
      '<td class="num">' + fmtQty(l.qty) + ' ' + esc(l.unit) + '</td><td class="num">' + fmt(l.price, 2) + '</td><td class="num">' + fmt(l.total, 2) + '</td></tr>').join('');
    const extras = project.extras.map((e) => '<div class="extra-row"><span>' + esc(e.desc) + (e.labor ? ' <span class="tag">työ</span>' : '') + '</span>' +
      '<span>' + fmtQty(e.qty) + ' ' + esc(e.unit) + ' × ' + fmt(e.price, 2) + ' €</span>' +
      '<button class="icon-btn small" data-delx="' + e.id + '" aria-label="Poista">' + ICONS.trashSm + '</button></div>').join('');
    const ap = project.approval;
    el.innerHTML =
      (rows ? '<div class="table-wrap"><table class="list"><thead><tr><th>Tuote / työ</th><th class="num">Määrä</th><th class="num">á € (alv 0)</th><th class="num">Yht. €</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p>Lisää kameroita ja kaapeleita, niin tarjous muodostuu automaattisesti.</p>') +
      '<div class="totals-box">' +
        '<div class="kv"><span>Yhteensä (alv 0 %)</span><b>' + fmtEur(q.subtotal) + '</b></div>' +
        (q.discount > 0 ? '<div class="kv"><span>Alennus ' + fmt(pr.discountPct, 1) + ' %</span><b>−' + fmtEur(q.discount) + '</b></div><div class="kv"><span>Alennettu (alv 0 %)</span><b>' + fmtEur(q.net) + '</b></div>' : '') +
        '<div class="kv"><span>ALV ' + fmt(pr.vatPct, 1) + ' %</span><b>' + fmtEur(q.vat) + '</b></div>' +
        '<div class="kv grand"><span>Yhteensä sis. alv</span><span>' + fmtEur(q.gross) + '</span></div>' +
      '</div>' +
      (pr.household.enabled && q.laborGross > 0 ?
        '<div class="hh-box">Työn osuus sis. alv: <b>' + fmtEur(q.laborGross) + '</b><br>Kotitalousvähennys (arvio, ' + fmt(pr.household.pct, 0) + ' % − omavastuu ' + fmt(pr.household.selfRisk, 0) + ' €): <b>−' + fmtEur(q.household) + '</b><br>Asiakkaan hinta vähennyksen jälkeen: <b>' + fmtEur(q.gross - q.household) + '</b></div>' : '') +
      '<div class="section-title">Lisärivit</div>' + (extras || '<p class="small-muted">Ei lisärivejä. Lisää esim. jatkovarsi, sähkötyö tai huoltosopimus.</p>') +
      '<div class="extra-form"><input type="text" id="xDesc" placeholder="Kuvaus"><input type="number" inputmode="decimal" id="xQty" placeholder="Määrä" value="1"><input type="number" inputmode="decimal" id="xPrice" placeholder="á € alv 0"></div>' +
      '<div class="switch-row" style="border-top:none"><span>Työtä (kotitalousvähennyskelpoinen)</span><button class="switch" id="xLabor"></button></div>' +
      '<div class="btn-row" style="margin-top:4px"><button class="btn" id="xAdd">+ Lisää rivi</button></div>' +
      '<div class="section-title">Hinnoittelu ja hyväksyntä</div>' +
      '<label class="fld"><span>Alennus (%)</span><input type="number" inputmode="decimal" id="qDisc" min="0" max="100" step="1" value="' + pr.discountPct + '"></label>' +
      (ap ? '<div class="info-box"><span class="approved">✓ Hyväksytty</span> ' + esc(ap.name) + ' · ' + esc(formatDateFi(ap.date)) + '<br><img src="' + ap.signature + '" alt="Allekirjoitus" style="max-width:220px;background:#fff;border-radius:6px;margin-top:6px"></div>' : '') +
      '<div class="btn-row wrap"><button class="btn" id="qPricing">Hinnasto</button><button class="btn" id="qSign">' + (ap ? 'Allekirjoita uudelleen' : 'Asiakkaan allekirjoitus') + '</button>' +
      (ap ? '<button class="btn danger" id="qUnsign">Poista hyväksyntä</button>' : '') + '</div>';

    el.querySelectorAll('[data-delx]').forEach((b) => b.addEventListener('click', () => {
      project.extras = project.extras.filter((e) => e.id !== b.dataset.delx);
      commit();
      renderHubTab();
    }));
    $('#xLabor').addEventListener('click', (e) => e.currentTarget.classList.toggle('on'));
    $('#xAdd').addEventListener('click', () => {
      const desc = $('#xDesc').value.trim();
      const qty = num($('#xQty').value, NaN);
      const price = num($('#xPrice').value, NaN);
      if (!desc || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price)) {
        toast('Täytä kuvaus, määrä ja hinta.', true);
        return;
      }
      project.extras.push({ id: uid('ext'), desc: desc.slice(0, 120), qty, unit: 'kpl', price, labor: $('#xLabor').classList.contains('on') });
      commit();
      renderHubTab();
    });
    $('#qDisc').addEventListener('change', (e) => {
      pr.discountPct = clamp(num(e.target.value, pr.discountPct), 0, 100);
      commit();
      renderHubTab();
    });
    $('#qPricing').addEventListener('click', () => switchModal(showPricingEditor));
    $('#qSign').addEventListener('click', () => switchModal(openSignature));
    if ($('#qUnsign')) {
      $('#qUnsign').addEventListener('click', () => {
        project.approval = null;
        commit();
        renderHubTab();
      });
    }
  }

  function renderCustomerTab(el) {
    const c = project.customer, o = project.offer, s = profile.seller;
    const inp = (path, label, val, type) => '<label class="fld"><span>' + label + '</span><input type="' + (type || 'text') + '" data-path="' + path + '" value="' + esc(val) + '"></label>';
    el.innerHTML =
      '<div class="section-title" style="border-top:none;margin-top:0;padding-top:0">Asiakas ja kohde</div>' +
      inp('project.name', 'Projektin nimi', project.name) +
      '<div class="two-col">' + inp('customer.name', 'Asiakas (nimi / yritys)', c.name) + inp('customer.contact', 'Yhteyshenkilö', c.contact) + '</div>' +
      inp('customer.address', 'Kohteen osoite', c.address) +
      '<div class="two-col">' + inp('customer.phone', 'Puhelin', c.phone, 'tel') + inp('customer.email', 'Sähköposti', c.email, 'email') + '</div>' +
      '<div class="section-title">Tarjous</div>' +
      '<div class="two-col">' + inp('offer.number', 'Tarjousnumero', o.number) + inp('offer.date', 'Päivämäärä', o.date, 'date') + '</div>' +
      inp('offer.validDays', 'Voimassa (päivää)', o.validDays, 'number') +
      '<label class="fld"><span>Saateteksti asiakkaalle</span><textarea data-path="offer.intro" placeholder="Kiitos tarjouspyynnöstänne. Ohessa ehdotuksemme kiinteistön kameravalvonnaksi…">' + esc(o.intro) + '</textarea></label>' +
      '<div class="section-title">Omat yritystiedot (tallentuvat kaikkiin projekteihin)</div>' +
      '<div class="two-col">' + inp('seller.company', 'Yritys', s.company) + inp('seller.businessId', 'Y-tunnus', s.businessId) + '</div>' +
      '<div class="two-col">' + inp('seller.name', 'Myyjä / yhteyshenkilö', s.name) + inp('seller.phone', 'Puhelin', s.phone, 'tel') + '</div>' +
      '<div class="two-col">' + inp('seller.email', 'Sähköposti', s.email, 'email') + inp('seller.address', 'Osoite', s.address) + '</div>' +
      '<label class="fld"><span>Tarjousehdot</span><textarea data-path="profile.terms">' + esc(profile.terms) + '</textarea></label>';
    el.querySelectorAll('[data-path]').forEach((field) => {
      const parts = field.dataset.path.split('.');
      const scope = parts[0], key = parts[1];
      const target = () => scope === 'seller' ? profile.seller : scope === 'profile' ? profile : scope === 'project' ? project : project[scope];
      const isProfile = scope === 'seller' || scope === 'profile';
      field.addEventListener('input', () => {
        const t = target();
        t[key] = field.type === 'number' ? clamp(Math.round(num(field.value, t[key])), 0, 3650) : field.value.slice(0, key === 'intro' || key === 'terms' ? 4000 : 200);
        if (isProfile) saveProfileSoon();
        if (key === 'name' && scope === 'project') updateStats();
      });
      field.addEventListener('change', () => {
        if (isProfile) saveProfile();
        else commit();
      });
    });
  }

  function formatDateFi(iso) {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    if (!m) return iso;
    return parseInt(m[3], 10) + '.' + parseInt(m[2], 10) + '.' + m[1];
  }

  function addDaysIso(iso, days) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
    d.setDate(d.getDate() + (days || 0));
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  // ======================================================================
  // Hinnasto
  // ======================================================================
  function showPricingEditor() {
    const pr = project.pricing;
    const f = (id, label, val, step, unit) => '<label class="fld"><span>' + label + '</span><div class="range-row">' +
      '<input type="number" inputmode="decimal" id="' + id + '" step="' + (step || 'any') + '" min="0" value="' + val + '" style="flex:1;width:auto;text-align:left">' +
      '<span class="unit" style="width:auto">' + unit + '</span></div></label>';
    openModal({
      title: 'Hinnasto (alv 0 %)',
      wide: true,
      html:
        '<p class="small-muted">Kameran tai NVR:n oma hinta (tuotemalli) ohittaa tyypin oletushinnan.</p>' +
        '<h4>Kamerat, oletushinnat</h4><div class="two-col">' + TYPE_ORDER.map((t) => f('pc_' + t, CAMERA_TYPES[t].label, pr.camera[t], 1, '€')).join('') + '</div>' +
        '<h4>NVR:t ja kytkimet, oletushinnat</h4><div class="two-col">' + Object.keys(NVR_TYPES).map((t) => f('pn_' + t, NVR_TYPES[t].label, pr.nvr[t], 1, '€')).join('') + '</div>' +
        '<h4>Tarvikkeet</h4><div class="two-col">' + f('p_cable', 'Kaapeli', pr.cablePerM, 0.1, '€/m') + f('p_acc', 'Kiinnikkeet ym. / kamera', pr.accessoryPerCamera, 1, '€') + f('p_hdd', 'Tallennuslevy', pr.hddPerTB, 1, '€/TB') + '</div>' +
        '<h4>Työ</h4><div class="two-col">' + f('p_rate', 'Tuntihinta', pr.laborRate, 1, '€/h') + f('p_lcam', 'Asennus / kamera', pr.laborPerCamera, 0.25, 'h') +
          f('p_lnvr', 'Asennus / NVR tai kytkin', pr.laborPerNvr, 0.25, 'h') + f('p_lcab', 'Kaapelointi', pr.laborPerCableM, 0.01, 'h/m') +
          f('p_setup', 'Käyttöönotto ja opastus', pr.setupHours, 0.5, 'h') + f('p_travel', 'Matkakulut', pr.travel, 1, '€') + '</div>' +
        '<h4>Laskutus</h4><div class="two-col">' + f('p_disc', 'Alennus', pr.discountPct, 1, '%') + f('p_vat', 'ALV', pr.vatPct, 0.1, '%') + '</div>' +
        '<div class="switch-row"><span>Näytä kotitalousvähennysarvio</span><button class="switch' + (pr.household.enabled ? ' on' : '') + '" id="p_hh"></button></div>' +
        '<div class="two-col">' + f('p_hhpct', 'Vähennys työn osuudesta', pr.household.pct, 1, '%') + f('p_hhself', 'Omavastuu', pr.household.selfRisk, 1, '€') + f('p_hhmax', 'Enimmäismäärä / hlö', pr.household.max, 1, '€') + '</div>' +
        '<p class="small-muted">Oletukset vuosille 2026–2027: 40 % työn osuudesta (sis. alv), omavastuu 150 € ja enintään 2 100 € henkilöä kohden vuodessa. Tarkista ajantasaiset tiedot Verohallinnolta.</p>' +
        '<div class="switch-row"><span>Tallenna myös oletushinnastoksi uusille projekteille</span><button class="switch on" id="p_def"></button></div>',
      buttons: [
        { label: 'Peruuta', onClick: () => switchModal(() => openHub('quote')) },
        {
          label: 'Tallenna', cls: 'primary', onClick: () => {
            const v = (id, def) => num($('#' + id).value, def);
            const next = {
              camera: {}, nvr: {},
              cablePerM: v('p_cable', pr.cablePerM), accessoryPerCamera: v('p_acc', pr.accessoryPerCamera), hddPerTB: v('p_hdd', pr.hddPerTB),
              laborRate: v('p_rate', pr.laborRate), laborPerCamera: v('p_lcam', pr.laborPerCamera), laborPerNvr: v('p_lnvr', pr.laborPerNvr),
              laborPerCableM: v('p_lcab', pr.laborPerCableM), setupHours: v('p_setup', pr.setupHours), travel: v('p_travel', pr.travel),
              discountPct: clamp(v('p_disc', pr.discountPct), 0, 100), vatPct: clamp(v('p_vat', pr.vatPct), 0, 100),
              household: {
                enabled: $('#p_hh').classList.contains('on'),
                pct: v('p_hhpct', pr.household.pct), selfRisk: v('p_hhself', pr.household.selfRisk), max: v('p_hhmax', pr.household.max)
              }
            };
            TYPE_ORDER.forEach((t) => { next.camera[t] = v('pc_' + t, pr.camera[t]); });
            Object.keys(NVR_TYPES).forEach((t) => { next.nvr[t] = v('pn_' + t, pr.nvr[t]); });
            project.pricing = mergePricing(next);
            if ($('#p_def').classList.contains('on')) {
              profile.pricing = clone(project.pricing);
              saveProfile();
            }
            commit();
            toast('Hinnasto tallennettu.');
            switchModal(() => openHub('quote'));
          }
        }
      ],
      onOpen: () => {
        modalBody.querySelectorAll('.switch').forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
      }
    });
  }

  // ======================================================================
  // Tuotekirjasto
  // ======================================================================
  function catalogSummary(m) {
    if (m.kind === 'nvr') return NVR_TYPES[m.type].label + ' · ' + m.ports + ' porttia' + (m.poeBudget ? ' · PoE ' + fmt(m.poeBudget, 0) + ' W' : '');
    return (CAMERA_TYPES[m.type] || CAMERA_TYPES.bullet).label + ' · ' + resolutionOf(m.resolution).id + ' · ' + fmt(m.hfov, 0) + '° · ' + fmt(m.range, 0) + ' m · ' + fmt(m.power, 1) + ' W';
  }

  function showCatalog() {
    const row = (m) => '<div class="cat-row"><div><b>' + esc(m.name) + '</b><small>' + esc(catalogSummary(m)) + '</small></div>' +
      '<span class="cat-price">' + fmt(m.price, 0) + ' €</span>' +
      '<button class="icon-btn small" data-edit="' + esc(m.id) + '" aria-label="Muokkaa">' + ICONS.editSm + '</button>' +
      '<button class="icon-btn small" data-del="' + esc(m.id) + '" aria-label="Poista">' + ICONS.trashSm + '</button></div>';
    const cams = profile.catalog.filter((m) => m.kind === 'camera');
    const nvrs = profile.catalog.filter((m) => m.kind === 'nvr');
    openModal({
      title: 'Tuotekirjasto',
      wide: true,
      html: '<p class="small-muted">Omat tuotteet ja hinnat (alv 0 %). Kirjasto on yhteinen kaikille projekteille. Valitse malli kameran ominaisuuspaneelista.</p>' +
        '<h4>Kamerat</h4>' + (cams.map(row).join('') || '<p class="small-muted">Ei kameroita.</p>') +
        '<h4>NVR:t ja kytkimet</h4>' + (nvrs.map(row).join('') || '<p class="small-muted">Ei laitteita.</p>'),
      buttons: [
        { label: 'Palauta oletukset', onClick: () => switchModal(() => confirmDialog('Palauta tuotekirjasto', 'Korvataanko tuotekirjasto oletustuotteilla?', 'Palauta', true).then((ok) => { if (ok) { profile.catalog = clone(DEFAULT_CATALOG); saveProfile(); } showCatalog(); })) },
        { label: '+ Kamera', onClick: () => switchModal(() => editCatalogItem(null, 'camera')) },
        { label: '+ NVR / kytkin', onClick: () => switchModal(() => editCatalogItem(null, 'nvr')) },
        { label: 'Sulje', cls: 'primary' }
      ],
      onOpen: () => {
        modalBody.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
          const item = profile.catalog.find((m) => m.id === b.dataset.edit);
          if (item) switchModal(() => editCatalogItem(item, item.kind));
        }));
        modalBody.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
          profile.catalog = profile.catalog.filter((m) => m.id !== b.dataset.del);
          saveProfile();
          switchModal(showCatalog);
        }));
      }
    });
  }

  function editCatalogItem(item, kind) {
    const m = item ? clone(item) : (kind === 'nvr'
      ? { kind: 'nvr', name: '', type: 'nvr', ports: 8, poeBudget: 0, price: 0 }
      : { kind: 'camera', name: '', type: 'bullet', resolution: '4MP', hfov: 90, range: 30, power: 6, price: 0 });
    const numF = (id, label, val, step) => '<label class="fld"><span>' + label + '</span><input type="number" inputmode="decimal" id="' + id + '" step="' + (step || 'any') + '" min="0" value="' + val + '"></label>';
    let html = '<label class="fld"><span>Tuotenimi</span><input type="text" id="cName" maxlength="80" value="' + esc(m.name) + '" placeholder="esim. Bullet 4MP 2,8 mm"></label>';
    if (m.kind === 'nvr') {
      html += '<label class="fld"><span>Tyyppi</span><select id="cType">' + Object.keys(NVR_TYPES).map((t) => '<option value="' + t + '"' + (m.type === t ? ' selected' : '') + '>' + NVR_TYPES[t].label + '</option>').join('') + '</select></label>' +
        '<div class="two-col">' + numF('cPorts', 'Portteja / kanavia', m.ports, 1) + numF('cBudget', 'PoE-budjetti (W)', m.poeBudget, 1) + '</div>';
    } else {
      html += '<div class="two-col"><label class="fld"><span>Tyyppi</span><select id="cType">' + TYPE_ORDER.map((t) => '<option value="' + t + '"' + (m.type === t ? ' selected' : '') + '>' + CAMERA_TYPES[t].label + '</option>').join('') + '</select></label>' +
        '<label class="fld"><span>Resoluutio</span><select id="cRes">' + RESOLUTIONS.map((r) => '<option value="' + r.id + '"' + (m.resolution === r.id ? ' selected' : '') + '>' + r.label + '</option>').join('') + '</select></label></div>' +
        '<div class="two-col">' + numF('cHfov', 'HFoV (°)', m.hfov, 1) + numF('cRange', 'Kantama (m)', m.range, 0.5) + numF('cPower', 'Teho (W)', m.power, 0.5) + '</div>';
    }
    html += numF('cPrice', 'Hinta (€, alv 0 %)', m.price, 1);
    openModal({
      title: item ? 'Muokkaa tuotetta' : 'Uusi tuote',
      html,
      buttons: [
        { label: 'Peruuta', onClick: () => switchModal(showCatalog) },
        {
          label: 'Tallenna', cls: 'primary', onClick: () => {
            const name = $('#cName').value.trim();
            if (!name) { toast('Anna tuotteelle nimi.', true); return false; }
            m.name = name;
            m.type = $('#cType').value;
            m.price = num($('#cPrice').value, 0);
            if (m.kind === 'nvr') {
              m.ports = num($('#cPorts').value, 8);
              m.poeBudget = num($('#cBudget').value, 0);
            } else {
              m.resolution = $('#cRes').value;
              m.hfov = num($('#cHfov').value, 90);
              m.range = num($('#cRange').value, 30);
              m.power = num($('#cPower').value, 6);
            }
            const clean = sanitizeCatalogItem(m);
            if (item) profile.catalog = profile.catalog.map((x) => x.id === item.id ? clean : x);
            else profile.catalog.push(clean);
            saveProfile();
            switchModal(showCatalog);
            return true;
          }
        }
      ]
    });
  }

  function saveCameraToCatalog(cam) {
    const t = CAMERA_TYPES[cam.type] || CAMERA_TYPES.bullet;
    promptText('Tallenna tuotekirjastoon', 'Tuotenimi:', cam.model || (t.label + ' ' + resolutionOf(cam.resolution).id + ' ' + fmt(cam.hfov, 0) + '°')).then((name) => {
      if (name === null || !name.trim()) return;
      const item = sanitizeCatalogItem({ kind: 'camera', name: name.trim(), type: cam.type, resolution: cam.resolution, hfov: cam.hfov, range: cam.range, power: cam.power, price: camPrice(cam) });
      profile.catalog.push(item);
      saveProfile();
      cam.model = item.name;
      cam.price = item.price;
      commit();
      refreshPanel();
      toast('Tallennettu tuotekirjastoon: ' + item.name);
    });
  }

  // ======================================================================
  // Asiakkaan allekirjoitus
  // ======================================================================
  function openSignature() {
    const q = buildQuote();
    let hasInk = false;
    openModal({
      title: 'Asiakkaan hyväksyntä',
      html:
        '<p>Hyväksyn tarjouksen <b>' + esc(project.offer.number) + '</b> (yhteensä <b>' + fmtEur(q.gross) + '</b> sis. alv) ja siinä kuvatun kameravalvontajärjestelmän toimituksen.</p>' +
        '<label class="fld"><span>Nimen selvennys</span><input type="text" id="sigName" maxlength="120" value="' + esc(project.customer.contact || project.customer.name) + '"></label>' +
        '<div class="fld-label"><span>Allekirjoitus</span><button class="link-btn" id="sigClear">Tyhjennä</button></div>' +
        '<canvas id="sigPad" class="sig-pad"></canvas>',
      buttons: [
        { label: 'Peruuta', onClick: () => switchModal(() => openHub('quote')) },
        {
          label: 'Hyväksy', cls: 'primary', onClick: () => {
            const name = $('#sigName').value.trim();
            if (!hasInk) { toast('Piirrä allekirjoitus kenttään.', true); return false; }
            if (!name) { toast('Kirjoita nimen selvennys.', true); return false; }
            project.approval = { name, date: new Date().toISOString(), signature: $('#sigPad').toDataURL('image/png') };
            commit();
            toast('Tarjous hyväksytty.');
            switchModal(() => openHub('quote'));
            return true;
          }
        }
      ],
      onOpen: () => {
        const pad = $('#sigPad');
        const scale = window.devicePixelRatio || 1;
        const r = pad.getBoundingClientRect();
        pad.width = Math.round(r.width * scale);
        pad.height = Math.round(r.height * scale);
        const pc = pad.getContext('2d');
        const reset = () => {
          pc.setTransform(1, 0, 0, 1, 0, 0);
          pc.fillStyle = '#ffffff';
          pc.fillRect(0, 0, pad.width, pad.height);
          pc.setTransform(scale, 0, 0, scale, 0, 0);
          pc.strokeStyle = '#cbd5e1';
          pc.lineWidth = 1;
          pc.beginPath();
          pc.moveTo(16, r.height - 36);
          pc.lineTo(r.width - 16, r.height - 36);
          pc.stroke();
          pc.strokeStyle = '#0f172a';
          pc.lineWidth = 2.4;
          pc.lineCap = 'round';
          pc.lineJoin = 'round';
          hasInk = false;
        };
        reset();
        let drawing = false, last = null;
        const pos = (e) => { const b = pad.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
        pad.addEventListener('pointerdown', (e) => {
          drawing = true;
          last = pos(e);
          try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ohitetaan */ }
          e.preventDefault();
        });
        pad.addEventListener('pointermove', (e) => {
          if (!drawing) return;
          const p = pos(e);
          pc.beginPath();
          pc.moveTo(last.x, last.y);
          pc.lineTo(p.x, p.y);
          pc.stroke();
          last = p;
          hasInk = true;
        });
        const end = () => { drawing = false; };
        pad.addEventListener('pointerup', end);
        pad.addEventListener('pointercancel', end);
        $('#sigClear').addEventListener('click', (e) => { e.preventDefault(); reset(); });
      }
    });
  }

  // ======================================================================
  // PDF-raportti / tarjous (HTML → Androidin tulostus → PDF)
  // ======================================================================
  function buildReportHtml() {
    syncCableEnds();
    const s = profile.seller, c = project.customer, o = project.offer;
    const q = buildQuote();
    const st = storageCalc();
    const t = totals();
    const ov = overallCoverage();
    const pr = project.pricing;
    const planCanvas = renderPlanCanvas(false, 2000, 900);
    const planUrl = planCanvas.toDataURL('image/jpeg', 0.88);
    const nl = (txt) => esc(txt || '');
    const badge = (cls, label) => '<span class="badge b-' + cls + '">' + esc(label) + '</span>';

    const camRows = project.cameras.map((cam, i) => {
      const det = cam.range * cam.detectPct / 100;
      const dc = doriClass(pixelDensity(cam, det));
      const g = camGeometry(cam);
      const ty = CAMERA_TYPES[cam.type] || CAMERA_TYPES.bullet;
      return '<tr><td>' + (i + 1) + '</td><td class="nw"><span class="dot" style="background:' + cam.color + '"></span><b>' + esc(cam.name) + '</b></td>' +
        '<td>' + esc(cam.model || ty.label) + '<br><span class="muted small">' + esc(resolutionOf(cam.resolution).label) + '</span></td>' +
        '<td class="n">' + fmt(cam.hfov, 0) + '°</td><td class="n">' + fmt(cam.range, 0) + ' m</td>' +
        '<td class="n">' + (g.tilt < 90 ? fmt(cam.mountHeight, 1) + ' m' : '–') + '</td>' +
        '<td>' + badge(dc.cls, dc.label) + '<br><span class="muted small">' + fmt(det, 0) + ' m etäisyydellä</span></td>' +
        '<td class="small">' + nl(cam.notes) + '</td></tr>';
    }).join('');

    const zoneRows = project.zones.map((z) => {
      const cov = zoneCoverage(z);
      if (!cov) return '';
      const cls = cov.pct >= 95 ? 'good' : cov.pct >= 80 ? 'warn' : 'bad';
      return '<tr><td>' + esc(z.name) + '</td><td class="n">' + fmt(cov.areaM2, 0) + ' m²</td><td class="n">' + badge(cls, fmt(cov.pct, 0) + ' %') + '</td><td class="n">' + fmt(cov.detectPct, 0) + ' %</td><td class="n">' + fmt(cov.blindM2, 0) + ' m²</td></tr>';
    }).join('');

    const sims = project.cameras.map((cam) => {
      const det = Math.max(1, cam.range * cam.detectPct / 100);
      const pd = pixelDensity(cam, det);
      const dc = doriClass(pd);
      return '<div class="sim"><img src="' + simImageDataUrl(cam, det, 420) + '" alt=""><div class="small"><b>' + esc(cam.name) + '</b> – ' + fmt(det, 0) + ' m: ' + fmt(pd, 0) + ' px/m, ' + esc(dc.label) + '</div></div>';
    }).join('');

    const quoteRows = q.lines.map((l) => '<tr><td>' + esc(l.desc) + '</td><td class="n">' + fmtQty(l.qty) + ' ' + esc(l.unit) + '</td><td class="n">' + fmt(l.price, 2) + '</td><td class="n">' + fmt(l.total, 2) + '</td></tr>').join('');
    const validUntil = formatDateFi(addDaysIso(o.date, o.validDays));
    const ap = project.approval;
    const sellerLines = [s.company, s.address, s.businessId ? 'Y-tunnus ' + s.businessId : '', s.name, s.phone, s.email].filter(Boolean).map(esc).join('<br>');
    const customerLines = [c.name, c.contact, c.address, c.phone, c.email].filter(Boolean).map(esc).join('<br>');
    const intro = o.intro || ('Kiitos tarjouspyynnöstänne. Esitämme kohteeseen ' + (c.address ? esc(c.address) + ' ' : '') +
      'kameravalvontajärjestelmän, jossa on ' + t.cameras + ' kameraa' + (ov ? ' ja valvottavien alueiden peitto on ' + fmt(ov.pct, 0) + ' %' : '') +
      '. Suunnitelma, kameroiden kuvatarkkuus, tallennus ja kustannukset on esitetty alla.');

    return '<!DOCTYPE html><html lang="fi"><head><meta charset="utf-8"><title>' + esc('Tarjous ' + o.number) + '</title><style>' +
      '@page{size:A4;margin:13mm 12mm}' +
      'body{font-family:Roboto,"Segoe UI",Arial,sans-serif;color:#111827;font-size:10.5pt;margin:0;line-height:1.4}' +
      'h1{font-size:19pt;margin:0 0 1mm;color:#0f172a}h2{font-size:12.5pt;margin:7mm 0 3mm;padding-bottom:1.2mm;border-bottom:2px solid #2563eb;color:#1e3a8a;page-break-after:avoid}' +
      '.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #2563eb;padding-bottom:4mm;margin-bottom:5mm;gap:6mm}' +
      '.head .right{text-align:right}.muted{color:#6b7280}.small{font-size:8.8pt}' +
      '.boxes{display:flex;gap:5mm}.box{flex:1;border:1px solid #d1d5db;border-radius:3mm;padding:3mm 4mm}' +
      '.box h3{margin:0 0 1.5mm;font-size:8.5pt;text-transform:uppercase;color:#6b7280;letter-spacing:.5px}' +
      '.kpis{display:flex;gap:3mm;margin:5mm 0}.kpi{flex:1;background:#eff6ff;border-radius:3mm;padding:3mm 2mm;text-align:center;font-size:8.8pt;color:#374151}' +
      '.kpi b{display:block;font-size:15pt;color:#1d4ed8;margin-bottom:.5mm}' +
      'table{width:100%;border-collapse:collapse;font-size:9.3pt}th{text-align:left;background:#f3f4f6;padding:1.8mm 2mm;font-weight:600}' +
      'td{padding:1.6mm 2mm;border-bottom:1px solid #e5e7eb;vertical-align:top}td.n,th.n{text-align:right;white-space:nowrap}' +
      'tr{page-break-inside:avoid}.plan{width:100%;border:1px solid #d1d5db;border-radius:2mm;display:block}' +
      '.sims{display:flex;flex-wrap:wrap;gap:4mm}.sim{width:calc(33.3% - 3mm);page-break-inside:avoid;margin-bottom:2mm}' +
      '.sim img{width:100%;border-radius:2mm;border:1px solid #d1d5db;image-rendering:pixelated;display:block;margin-bottom:1mm}' +
      '.tot{width:60%;margin-left:auto;margin-top:2mm}.tot td{border:none;padding:.8mm 2mm}.tot .grand td{font-size:12pt;font-weight:700;border-top:2px solid #111827;padding-top:2mm}' +
      '.hh{background:#f0fdf4;border:1px solid #86efac;border-radius:3mm;padding:3mm 4mm;margin-top:3mm;font-size:9.5pt}' +
      '.sig{display:flex;gap:10mm;margin-top:5mm;page-break-inside:avoid}.sigbox{flex:1}.sigline{border-bottom:1px solid #111827;height:18mm;display:flex;align-items:flex-end}' +
      '.sigline img{max-height:17mm;max-width:100%}.nw{white-space:nowrap}.dot{display:inline-block;width:3mm;height:3mm;border-radius:50%;margin-right:1.5mm;vertical-align:middle}' +
      '.badge{display:inline-block;padding:.3mm 1.8mm;border-radius:2mm;font-size:8.3pt;font-weight:600;white-space:nowrap}' +
      '.b-good{background:#dcfce7;color:#166534}.b-warn{background:#fef3c7;color:#92400e}.b-bad{background:#fee2e2;color:#991b1b}' +
      '.note{background:#f9fafb;border-left:3px solid #2563eb;padding:2.5mm 4mm;margin:3mm 0;white-space:pre-wrap}' +
      '.terms{white-space:pre-wrap;font-size:9pt;color:#374151}.pb{page-break-before:always}.avoid{page-break-inside:avoid}' +
      '</style></head><body>' +
      '<div class="head"><div><div class="muted small">' + (s.company ? esc(s.company) : 'Kameravalvonnan suunnitelma') + '</div><h1>Kameravalvonnan suunnitelma ja tarjous</h1>' +
      '<div class="muted">' + esc(project.name) + '</div></div>' +
      '<div class="right small"><b>Tarjous ' + esc(o.number) + '</b><br>Päiväys ' + esc(formatDateFi(o.date)) + (o.validDays ? '<br>Voimassa ' + esc(validUntil) + ' asti' : '') + '</div></div>' +
      '<div class="boxes"><div class="box"><h3>Asiakas</h3>' + (customerLines || '<span class="muted">–</span>') + '</div>' +
      '<div class="box"><h3>Tarjoaja</h3>' + (sellerLines || '<span class="muted">–</span>') + '</div></div>' +
      '<div class="note">' + (o.intro ? nl(o.intro) : intro) + '</div>' +
      '<div class="kpis"><div class="kpi"><b>' + t.cameras + '</b>kameraa</div>' +
      '<div class="kpi"><b>' + (ov ? fmt(ov.pct, 0) + ' %' : '–') + '</b>valvonnan peitto</div>' +
      '<div class="kpi"><b>' + (t.cameras ? fmt(Math.min(st.daysAchieved, 9999), 0) : '–') + '</b>vrk tallennus</div>' +
      '<div class="kpi"><b>' + fmt(q.gross, 0) + ' €</b>yhteensä sis. alv</div></div>' +
      '<h2>Valvontasuunnitelma</h2><img class="plan" src="' + planUrl + '" alt="Suunnitelma">' +
      '<p class="small muted">Värilliset sektorit kuvaavat kameroiden näkökenttiä ja tummemmat vyöhykkeet tunnistusetäisyyttä. Seinät ja rakennukset katkaisevat näkymän.' +
      (project.zones.length && project.settings.showCoverage ? ' Punaisella merkityt kohdat valvottavilla alueilla ovat katvealueita.' : '') + '</p>' +
      (zoneRows ? '<div class="avoid"><h2>Valvottavien alueiden peitto</h2><table><thead><tr><th>Alue</th><th class="n">Pinta-ala</th><th class="n">Peitto</th><th class="n">Tunnistus</th><th class="n">Katvealue</th></tr></thead><tbody>' + zoneRows + '</tbody></table></div>' : '') +
      (camRows ? '<h2>Kamerat</h2><table><thead><tr><th>#</th><th>Tunnus</th><th>Malli</th><th class="n">Kuvakulma</th><th class="n">Kantama</th><th class="n">Korkeus</th><th>Kuvatarkkuus</th><th>Huomiot</th></tr></thead><tbody>' + camRows + '</tbody></table>' : '') +
      (sims ? '<h2>Miltä kuva näyttää?</h2><p class="small muted">Havainnollistus kunkin kameran tunnistusvyöhykkeen rajalta (henkilö ja rekisterikilpi). Luokitus IEC 62676-4: havaitseminen 25, tarkkailu 62, tunnistaminen 125 ja yksilöinti 250 px/m.</p><div class="sims">' + sims + '</div>' : '') +
      (t.cameras ? '<div class="avoid"><h2>Tallennus</h2><table><tbody>' +
        '<tr><td>Pakkaus ja kuvanopeus</td><td class="n">' + esc(CODECS[project.recording.codec].label) + ', ' + project.recording.fps + ' kuvaa/s</td></tr>' +
        '<tr><td>Tallennustapa</td><td class="n">' + (project.recording.mode === 'motion' ? 'Liiketallennus (n. ' + fmt(project.recording.activityPct, 0) + ' % ajasta)' : 'Jatkuva tallennus') + '</td></tr>' +
        '<tr><td>Kokonaisbittinopeus</td><td class="n">' + fmt(st.totalMbps, 1) + ' Mbps</td></tr>' +
        '<tr><td>Tallennuskapasiteetti</td><td class="n">' + esc(st.rec.text) + '</td></tr>' +
        '<tr><td>Arvioitu tallennusaika</td><td class="n"><b>' + fmt(Math.min(st.daysAchieved, 9999), 0) + ' vrk</b></td></tr></tbody></table></div>' : '') +
      '<div class="pb"></div><h2>Tarjous</h2>' +
      (quoteRows ? '<table><thead><tr><th>Tuote / työ</th><th class="n">Määrä</th><th class="n">á € (alv 0 %)</th><th class="n">Yhteensä €</th></tr></thead><tbody>' + quoteRows + '</tbody></table>' : '<p>–</p>') +
      '<table class="tot"><tbody><tr><td>Yhteensä (alv 0 %)</td><td class="n">' + fmtEur(q.subtotal) + '</td></tr>' +
      (q.discount > 0 ? '<tr><td>Alennus ' + fmt(pr.discountPct, 1) + ' %</td><td class="n">−' + fmtEur(q.discount) + '</td></tr><tr><td>Alennettu hinta (alv 0 %)</td><td class="n">' + fmtEur(q.net) + '</td></tr>' : '') +
      '<tr><td>ALV ' + fmt(pr.vatPct, 1) + ' %</td><td class="n">' + fmtEur(q.vat) + '</td></tr>' +
      '<tr class="grand"><td>Yhteensä sis. alv</td><td class="n">' + fmtEur(q.gross) + '</td></tr></tbody></table>' +
      (pr.household.enabled && q.laborGross > 0 ? '<div class="hh">Työn osuus sis. alv <b>' + fmtEur(q.laborGross) + '</b> on kotitalousvähennyskelpoista. Arvioitu vähennys ' + fmt(pr.household.pct, 0) +
        ' % (omavastuu ' + fmt(pr.household.selfRisk, 0) + ' €): <b>' + fmtEur(q.household) + '</b> → hinta vähennyksen jälkeen <b>' + fmtEur(q.gross - q.household) + '</b>. Vähennys on henkilökohtainen ja haetaan verottajalta.</div>' : '') +
      (profile.terms ? '<h2>Ehdot</h2><div class="terms">' + nl(profile.terms) + '</div>' : '') +
      '<h2>Hyväksyntä</h2><p class="small">Hyväksyn tarjouksen ' + esc(o.number) + ' ja siinä kuvatun toimituksen.</p>' +
      '<div class="sig"><div class="sigbox"><div class="sigline">' + (ap ? '<img src="' + ap.signature + '" alt="">' : '') + '</div><div class="small">Asiakas: ' + (ap ? esc(ap.name) + ', ' + esc(formatDateFi(ap.date)) : 'nimi, päiväys') + '</div></div>' +
      '<div class="sigbox"><div class="sigline"></div><div class="small">Tarjoaja: ' + (s.name ? esc(s.name) : 'nimi, päiväys') + (s.company ? ', ' + esc(s.company) : '') + '</div></div></div>' +
      '<p class="small muted" style="margin-top:3mm">Laadittu Kamerasuunnittelija-sovelluksella ' + esc(formatDateFi(dateStamp())) + '. Kuvatarkkuusarviot ovat suuntaa-antavia.</p>' +
      '</body></html>';
  }

  function reportJobName() {
    return safeFileName('Tarjous_' + (project.offer.number || '') + '_' + (project.customer.name || project.name));
  }

  function printReport() {
    let html;
    try {
      html = buildReportHtml();
    } catch (e) {
      toast('Raportin luonti epäonnistui: ' + e.message, true);
      return;
    }
    if (bridge && bridge.printHtml) {
      bridge.printHtml(html, reportJobName());
      toast('Valitse tulostimeksi "Tallenna PDF-muodossa" ja paina PDF-painiketta.');
      return;
    }
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(frame);
    frame.onload = () => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (e) {
        toast('Tulostus ei onnistunut tässä selaimessa.', true);
      }
      setTimeout(() => frame.remove(), 60000);
    };
    frame.srcdoc = html;
  }

  function saveReportHtml() {
    let html;
    try {
      html = buildReportHtml();
    } catch (e) {
      toast('Raportin luonti epäonnistui: ' + e.message, true);
      return;
    }
    outputFile(reportJobName() + '.html', 'text/html', html, false);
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
    fit: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    present: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/><path d="m10 7.5 4.5 2.5-4.5 2.5z"/></svg>',
    pdf: '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
    euro: '<svg viewBox="0 0 24 24"><path d="M18 7a6.5 6.5 0 1 0 0 10"/><path d="M4 10h9M4 14h9"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
    share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
    trashSm: '<svg class="sm" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    editSm: '<svg class="sm" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'
  };

  function menuItem(id, icon, title, sub, danger) {
    return '<button class="menu-item' + (danger ? ' danger' : '') + '" data-action="' + id + '">' + ICONS[icon] +
      '<span>' + title + (sub ? '<small>' + sub + '</small>' : '') + '</span></button>';
  }

  function showMenu() {
    const actions = {
      hub: () => openHub('quote'),
      pdf: printReport,
      present: () => setPresenting(true),
      new: newPlan,
      open: openProjectPicker,
      save: saveProject,
      png: exportPng,
      csv: exportCsv,
      html: saveReportHtml,
      bg: pickImage,
      rmbg: () => confirmDialog('Poista taustakuva', 'Poistetaanko taustakuva? Kamerat ja muut kohteet säilyvät.', 'Poista', true)
        .then((ok) => { if (ok) removeBackground(); }),
      rename: renameProject,
      catalog: showCatalog,
      pricing: showPricingEditor,
      settings: showSettings,
      fit: fitView,
      help: showHelp
    };
    openModal({
      title: 'Valikko',
      html: '<div class="menu-list">' +
        menuItem('hub', 'euro', 'Tarjous, tallennus ja asiakastiedot', 'Hinnoittelu, kotitalousvähennys, allekirjoitus') +
        menuItem('pdf', 'pdf', 'Luo PDF-tarjous / raportti', 'Suunnitelma, peitto, kuvatarkkuus, tallennus ja hinta') +
        menuItem('present', 'present', 'Esitystila asiakkaalle', 'Selkeä näkymä ilman muokkaustyökaluja') +
        '<div class="menu-sep"></div>' +
        menuItem('save', 'save', 'Tallenna projekti (.json)', 'Tallenna laitteeseen tai jaa') +
        menuItem('open', 'open', 'Avaa projekti (.json)', 'Lataa aiemmin tallennettu suunnitelma') +
        menuItem('new', 'file', 'Uusi suunnitelma', '') +
        '<div class="menu-sep"></div>' +
        menuItem('png', 'image', 'Vie kuva (.png)', 'Koko suunnitelma taustakuvineen') +
        menuItem('csv', 'table', 'Vie laiteluettelo ja tarjous (.csv)', 'Avautuu Excelissä') +
        menuItem('html', 'share', 'Jaa raportti (.html)', 'Lähetä raportti sähköpostilla tai viestillä') +
        '<div class="menu-sep"></div>' +
        menuItem('bg', 'image', bgData ? 'Vaihda taustakuva' : 'Lataa taustakuva', 'PNG, JPG tai WebP') +
        (bgData ? menuItem('rmbg', 'trash', 'Poista taustakuva', '', true) : '') +
        menuItem('rename', 'edit', 'Nimeä projekti', esc(project.name)) +
        menuItem('catalog', 'box', 'Tuotekirjasto', 'Omat kameramallit ja hinnat') +
        menuItem('pricing', 'euro', 'Hinnasto', 'Työ, tarvikkeet, ALV ja alennus') +
        menuItem('settings', 'gear', 'Asetukset', 'Kaapelivara, nimiöt, vyöhykkeet, katvealueet') +
        menuItem('fit', 'fit', 'Sovita näkymä', '') +
        menuItem('help', 'help', 'Ohje', '') +
        '</div>',
      buttons: [{ label: 'Sulje', cls: 'primary' }],
      onOpen: () => {
        modalBody.querySelectorAll('.menu-item').forEach((b) => b.addEventListener('click', () => {
          const fn = actions[b.dataset.action];
          closeModal();
          if (fn) setTimeout(fn, 40);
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
        '<div class="switch-row"><span>Näytä katvealueet valvottavilla alueilla</span><button class="switch' + (s.showCoverage ? ' on' : '') + '" id="setCov"></button></div>' +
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
            s.showCoverage = $('#setCov').classList.contains('on');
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
      wide: true,
      html:
        '<h4>1. Taustakuva ja mittakaava</h4>' +
        '<ul><li>Lataa pohjakuva tai ilmakuva valikosta tai aloitusnäkymästä.</li>' +
        '<li>Zoomaa kahdella sormella ja siirrä karttaa vetämällä tyhjästä kohdasta.</li>' +
        '<li>Valitse <b>Mittakaava</b>, napauta kaksi pistettä (esim. seinän päät) ja syötä niiden todellinen etäisyys metreinä.</li></ul>' +
        '<h4>2. Kamerat</h4>' +
        '<ul><li>Valitse <b>Kamera</b> ja napauta paikka. Valitse paneelista tuotemalli kirjastosta tai säädä arvot itse.</li>' +
        '<li>Kierrä kameraa valkoisesta kahvasta ja säädä kantamaa värillisestä vinoneliöstä.</li>' +
        '<li><b>Asennuskorkeus</b> ja <b>kallistus</b> laskevat kameran alle jäävän katvealueen. Valitun kameran katve näkyy punaisena.</li>' +
        '<li><b>Näytä miltä kuva näyttää</b> havainnollistaa henkilön ja rekisterikilven tarkkuuden valitulla etäisyydellä (DORI).</li></ul>' +
        '<h4>3. Esteet ja valvottavat alueet</h4>' +
        '<ul><li><b>Este</b>: piirrä seinät, aidat ja rakennukset. Ne katkaisevat näkökentät.</li>' +
        '<li><b>Alue</b>: piirrä valvottava alue, esimerkiksi piha tai pysäköintialue. Sovellus laskee peittoprosentin ja näyttää katvealueet punaisella.</li>' +
        '<li><b>Merkintä</b>: lisää kartalle tekstejä, kuten Pääovi tai Autokatos.</li></ul>' +
        '<h4>4. NVR ja kaapelointi</h4>' +
        '<ul><li>Lisää <b>NVR</b> tai PoE-kytkin. Vedä <b>Kaapeli</b> kamerasta NVR:ään. Pituuteen lisätään varaprosentti.</li></ul>' +
        '<h4>5. Myynti ja asiakas</h4>' +
        '<ul><li>Σ-painike avaa projektinäkymän: <b>Yhteenveto</b>, <b>Tallennus</b> (levytila ja tallennusaika), <b>Tarjous</b> (hinnat, ALV ja kotitalousvähennys) ja <b>Asiakas</b> (asiakas- ja yritystiedot).</li>' +
        '<li><b>Esitystila</b> (näyttökuvake) näyttää asiakkaalle selkeän näkymän. Kameraa napauttamalla näkee kuvan tarkkuuden.</li>' +
        '<li><b>PDF-tarjous</b> kokoaa kansilehden, suunnitelman, peiton, kuvatarkkuusesimerkit, tallennuksen, hinnat ja allekirjoituksen. Valitse tulostimeksi <i>Tallenna PDF-muodossa</i>.</li>' +
        '<li>Asiakas voi allekirjoittaa tarjouksen suoraan laitteen näytölle (Tarjous-välilehti).</li>' +
        '<li>Tuotekirjastoon ja hinnastoon tallennetut omat tuotteet ja hinnat ovat käytössä kaikissa projekteissa.</li></ul>' +
        '<h4>6. Tallennus ja jakaminen</h4>' +
        '<ul><li>Suunnitelma tallentuu automaattisesti. Projektin (.json), kuvan (.png) ja CSV:n voi tallentaa tai jakaa suoraan sähköpostiin tai viestiin.</li></ul>' +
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
    if (presenting) {
      setPresenting(false);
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
  $('#btnPresent').addEventListener('click', () => setPresenting(true));
  $('#btnPresentExit').addEventListener('click', () => setPresenting(false));
  $('#btnPresentCoverage').addEventListener('click', () => {
    project.settings.showCoverage = !project.settings.showCoverage;
    commit();
    updatePresentCoverageButton();
  });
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
    loadProfile();
    project = newProject();
    if (window.ResizeObserver) new ResizeObserver(() => resizeCanvas()).observe(stage);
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
    select,
    openHub,
    buildQuote,
    storageCalc,
    zoneCoverage,
    overallCoverage,
    buildReportHtml,
    setPresenting,
    showCameraView,
    camGeometry,
    get profile() { return profile; }
  };
})();
