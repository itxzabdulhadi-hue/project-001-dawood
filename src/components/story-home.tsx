"use client";

/**
 * 3MEEMS scroll story with a "3MEEMS" hero headline.
 *
 * A faithful adaptation of the Emberleaf "Taste Autumn" 8-state
 * scroll-scrubbed page (fixed stage, Figma Smart-Animate states,
 * Lenis smooth wheel, settle-on-release), re-themed for the
 * 3MEEMS Mishkat bottle: tea ingredients become perfume notes, the
 * funnel blends an essence drop, and the drop lands in the big
 * red Mishkat bottle whose black cap drops on like a lid
 * before the bottle shrinks under the 3MEEMS wordmark.
 */
import Lenis from "lenis";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatPrice, getProduct } from "@/lib/products";

/* ------------------------------------------------------------------ */
/* Assets (Higgsfield proxy, Access-Control-Allow-Origin: *)          */
/* ------------------------------------------------------------------ */
const HIGGS = (url: string, w: number) =>
  `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent(url)}&w=${w}&q=85`;

const URL_DUNES =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261124_025933_fa37857a-0e54-406c-ae1a-9983cf44beaa.png";
const URL_FLOWERS =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261124_025937_de627bd0-51ca-4cd2-bb18-42078b8b6ae8.png";
const URL_INGR =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261124_030133_951f1e52-743a-4384-8e3b-b48d09875864.png";
const URL_FUNNEL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261124_025837_8a2d9b71-23b2-4369-b282-6a9fc7da56df.png";

const INGR_SHEET = { w: 2048, h: 1152 };
const FUNNEL_CROP = { x: 622, y: 184, w: 1636, h: 2578, natural: 2880 };
const FLOWER_L = { x: 0, y: 314, w: 579, h: 838 };
const FLOWER_R = { x: 1431, y: 363, w: 617, h: 789 };
const CREST = 413 / 1152; // hill crest fraction of the dunes image

/* Mishkat cutout slices (scripts/make-bottle-cutout.py) */
const BODY_ASPECT = 1045 / 993; // h/w
const CAP_ASPECT = 236 / 993; // h/w (black cap slice)
const DROP_ASPECT = 355 / 219;
/* Scroll distance per story step, in viewport heights. The
   Emberleaf spec uses 1; 0.55 gives a ~5s full top-to-bottom scroll at a normal pace. */
const STORY_STEP_FACTOR = 0.55;
/* Wheel tuning, identical in every browser: Firefox was the reference
   ("perfect"), Chrome/Brave felt slow because (a) the template's global
   `scroll-behavior:smooth` compounded with Lenis there — now disabled on
   the story page in CSS — and (b) line-mode wheel deltas were converted
   at 16.7px/line. One standard notch is ~3 lines ≈ 100px, so line-mode
   deltas are normalised at 100/3 px per line (see virtualScroll below). */
const WHEEL_LERP = 0.18;
const WHEEL_MULTIPLIER = 1.8;
const LINE_HEIGHT_PX = 100 / 3;

/* Ingredient sprite boxes in the 2048x1152 sheet (x, y, w, h) */
type IngrId = "rose" | "tea" | "peel" | "cassia" | "amber" | "card";
const INGREDIENTS: { id: IngrId; label: string; box: [number, number, number, number] }[] = [
  { id: "rose", label: "ROSE", box: [61, 655, 409, 346] },
  { id: "tea", label: "BLACK TEA", box: [57, 144, 437, 343] },
  { id: "peel", label: "BERGAMOT", box: [1561, 187, 410, 295] },
  { id: "cassia", label: "CASSIA", box: [1054, 173, 435, 275] },
  { id: "amber", label: "AMBER", box: [616, 650, 338, 323] },
  { id: "card", label: "CARDAMOM", box: [563, 158, 420, 290] },
];
const DROP_BOX: [number, number, number, number] = [1151, 633, 219, 355];

function spriteStyle(box: [number, number, number, number]): React.CSSProperties {
  const [x, y, w, h] = box;
  return {
    backgroundImage: `url("${HIGGS(URL_INGR, 2048)}")`,
    backgroundSize: `${(INGR_SHEET.w / w) * 100}% ${(INGR_SHEET.h / h) * 100}%`,
    backgroundPosition: `${(x / (INGR_SHEET.w - w)) * 100}% ${(y / (INGR_SHEET.h - h)) * 100}%`,
    backgroundRepeat: "no-repeat",
    aspectRatio: `${w} / ${h}`,
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** cubic-bezier(0, 0, 0.58, 1) — Figma "Ease out" */
function easeOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  // X(u) = 1.74(1-u)u^2 + u^3 ; Y(u) = 3(1-u)u^2 + u^3
  let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 24; i++) {
    u = (lo + hi) / 2;
    const x = 1.74 * (1 - u) * u * u + u * u * u;
    if (x < t) lo = u; else hi = u;
  }
  return 3 * (1 - u) * u * u + u * u * u;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image load failed: ${src}`));
    img.src = src;
  });
}

function canvasFrom(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return c;
}

/** White key: alpha from distance-from-white, then un-mix the white. */
function whiteKey(src: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = src.getContext("2d", { willReadFrequently: true })!;
  const data = ctx.getImageData(0, 0, src.width, src.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const m = Math.max(255 - px[i], 255 - px[i + 1], 255 - px[i + 2]);
    const a = clamp((m - 14) / 46, 0, 1);
    px[i + 3] = Math.round(a * 255);
    if (a > 0 && a < 1) {
      px[i] = 255 - (255 - px[i]) / a;
      px[i + 1] = 255 - (255 - px[i + 1]) / a;
      px[i + 2] = 255 - (255 - px[i + 2]) / a;
    }
  }
  ctx.putImageData(data, 0, 0);
  return src;
}

/** Funnel key: remove the flat apricot backdrop colour. */
function funnelKey(src: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = src.getContext("2d", { willReadFrequently: true })!;
  const imgData = ctx.getImageData(0, 0, src.width, src.height);
  const px = imgData.data;
  // backdrop colour: 24x24 patch at (4,4)
  let br = 0, bg = 0, bb = 0, n = 0;
  for (let y = 4; y < 28 && y < src.height; y++) {
    for (let x = 4; x < 28 && x < src.width; x++) {
      const i = (y * src.width + x) * 4;
      br += px[i]; bg += px[i + 1]; bb += px[i + 2]; n++;
    }
  }
  if (n) { br /= n; bg /= n; bb /= n; }
  for (let i = 0; i < px.length; i += 4) {
    const dr = px[i] - br, dg = px[i + 1] - bg, db = px[i + 2] - bb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    let a = clamp((dist - 5) / 70, 0, 1);
    if (a <= 0) { px[i + 3] = 0; continue; }
    a = Math.min(1, a * 1.05 + 0.04);
    px[i] = br + dr / a;
    px[i + 1] = bg + dg / a;
    px[i + 2] = bb + db / a;
    px[i + 3] = Math.round(a * 255);
  }
  ctx.putImageData(imgData, 0, 0);
  return src;
}

function cropCanvas(src: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  c.getContext("2d")!.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

/* ------------------------------------------------------------------ */
/* Frame metrics + the 8 states                                         */
/* ------------------------------------------------------------------ */
type Pt = { x: number; y: number; w: number; r: number; o: number };
type TopPt = { t: number; w: number; o: number };

interface Metrics {
  desk: boolean;
  vw: number; vh: number;
  W: number; H: number;
  u: number; ox: number; oy: number; spread: number;
  BELOW: number; ABOVE: number;
  hill: number;
  headlineFsF: number; essenceFsF: number; markFsF: number;
  labelFsPx: number; subFsF: number; ctaFsF: number;
  funW: number; funnelHF: number;
  dunesWpx: number; dunesHpx: number; dunesRestTopPx: number;
  flWpx: number; flLRestTopPx: number; flRRestTopPx: number;
  flLHpx: number; flRHpx: number;
  bigW: number; markY: number;
}

interface States {
  centre: Record<string, Pt[]>;
  bottleBody: TopPt[];
  bottleSpray: TopPt[];
  funnelTop: number[];
  headline: { tx: number; ty: number; o: number }[];
  dunesTopPx: number[];
  flTopPx: { l: number[]; r: number[] };
  bgField: number[];
  bgProd: number[];
}

const pt = (x: number, y: number, w: number, r: number, o = 1): Pt => ({ x, y, w, r, o });
const rep = <T,>(v: T, n = 8): T[] => Array.from({ length: n }, () => v);

function buildStates(m: Metrics): States {
  const d = m.desk;
  const W = m.W;
  const cx = W / 2;
  const funnelHF = m.funnelHF;

  /* --- ingredients ------------------------------------------------ */
  const hero: Record<IngrId, [number, number, number, number]> = d
    ? { tea: [300, 560, 100, -8], card: [1035, 520, 92, 6], rose: [585, 628, 96, -4], peel: [1215, 612, 104, 10], cassia: [860, 575, 104, -6], amber: [430, 720, 78, 0] }
    : { tea: [70, 450, 62, -8], card: [300, 430, 58, 6], rose: [180, 520, 62, -4], peel: [330, 560, 64, 10], cassia: [120, 610, 66, -6], amber: [250, 640, 50, 0] };

  const gridCol: Record<IngrId, number> = d
    ? { rose: 292, tea: 720, peel: 1150, cassia: 292, amber: 720, card: 1150 }
    : { rose: 105, tea: 285, peel: 105, cassia: 285, amber: 105, card: 285 };
  const gridY: Record<IngrId, number> = d
    ? { rose: 355, tea: 355, peel: 355, cassia: 712, amber: 712, card: 712 }
    : { rose: 232, tea: 232, peel: 440, cassia: 440, amber: 648, card: 648 };
  const labelY: Record<IngrId, number> = d
    ? { rose: 188, tea: 188, peel: 188, cassia: 548, amber: 548, card: 548 }
    : { rose: 140, tea: 140, peel: 348, cassia: 348, amber: 556, card: 556 };
  const gridW: Record<IngrId, number> = d
    ? { rose: 230, tea: 240, peel: 228, cassia: 240, amber: 180, card: 236 }
    : { rose: 138, tea: 146, peel: 136, cassia: 146, amber: 110, card: 142 };

  const gatherC: [number, number] = d ? [720, 175] : [195, 190];
  const gatherOff: Record<IngrId, [number, number, number, number]> = d
    ? { rose: [-120, -20, 150, -10], tea: [10, -55, 165, 0], peel: [125, -5, 140, 12], cassia: [-55, 55, 150, -14], amber: [75, 58, 108, 8], card: [0, 25, 140, 4] }
    : { rose: [-70, -12, 92, -10], tea: [6, -34, 100, 0], peel: [74, -3, 86, 12], cassia: [-34, 34, 92, -14], amber: [46, 36, 66, 8], card: [0, 15, 86, 4] };

  const inFunnel: Record<IngrId, [number, number, number, number]> = d
    ? { rose: [636, 178, 160, -8], tea: [806, 170, 168, 4], cassia: [660, 262, 152, -16], card: [790, 270, 148, 10], peel: [716, 350, 132, 6], amber: [724, 424, 96, 0] }
    : { rose: [150, 200, 88, -8], tea: [240, 196, 94, 4], cassia: [160, 258, 84, -16], card: [232, 262, 80, 10], peel: [185, 316, 74, 6], amber: [204, 368, 56, 0] };

  const shift4 = d ? -560 : -330;
  const shift5 = d ? -810 : -610;

  const centre: Record<string, Pt[]> = {};
  (Object.keys(hero) as IngrId[]).forEach((id) => {
    const [hx, hy, hw, hr] = hero[id];
    const gw = gridW[id];
    const [gox, goy, gw2, gr] = gatherOff[id];
    const [fx, fy, fw, fr] = inFunnel[id];
    centre[`ing_${id}`] = [
      pt(hx, hy, hw, hr),
      pt(gridCol[id], gridY[id], gw, 0),
      pt(gatherC[0] + gox, gatherC[1] + goy, gw2, gr),
      pt(fx, fy, fw, fr),
      pt(fx, fy + shift4, fw, fr),
      pt(fx, fy + shift5 - 200, fw, fr, 0),
      pt(fx, fy + shift5 - 200, fw, fr, 0),
      pt(fx, fy + shift5 - 200, fw, fr, 0),
    ];
    centre[`lab_${id}`] = [
      pt(gridCol[id], labelY[id] + 24, 400, 0, 0),
      pt(gridCol[id], labelY[id], 400, 0, 1),
      pt(gridCol[id], labelY[id] - 14, 400, 0, 0),
      pt(gridCol[id], labelY[id] - 14, 400, 0, 0),
      pt(gridCol[id], labelY[id] - 14, 400, 0, 0),
      pt(gridCol[id], labelY[id] - 14, 400, 0, 0),
      pt(gridCol[id], labelY[id] - 14, 400, 0, 0),
      pt(gridCol[id], labelY[id] - 14, 400, 0, 0),
    ];
  });

  /* --- funnel ----------------------------------------------------- */
  const funTop2 = d ? 660 : 640;
  const funTop3 = d ? 89 : 150;
  const funnelTop = [
    m.BELOW + 60,
    m.BELOW + 60,
    funTop2,
    funTop3,
    funTop3 + shift4,
    funTop3 + shift5 - 0.4 * funnelHF,
    funTop3 + shift5 - 0.4 * funnelHF,
    funTop3 + shift5 - 0.4 * funnelHF,
  ];

  /* --- ESSENCE word ------------------------------------------------ */
  const essenceFs = m.essenceFsF;
  const essenceWaitY = Math.max(d ? 1080 : 960, m.BELOW + essenceFs * 0.7);
  const essence3Y = d ? 600 : 548;
  centre.essence = [
    pt(cx, essenceWaitY, 400, 0),
    pt(cx, essenceWaitY, 400, 0),
    pt(cx, essenceWaitY, 400, 0),
    pt(cx, essence3Y, 400, 0),
    pt(cx, essence3Y + shift4, 400, 0),
    pt(cx, essence3Y + shift5 - 300, 400, 0, 0),
    pt(cx, essence3Y + shift5 - 300, 400, 0, 0),
    pt(cx, essence3Y + shift5 - 300, 400, 0, 0),
  ];

  /* --- drop -------------------------------------------------------- */
  const dropW = d ? 34 : 22;
  const dropH = dropW * DROP_ASPECT;
  const bigTop = d ? 480 : 470;
  const spout4 = funTop3 + funnelHF + shift4;
  centre.drop = [
    pt(cx, m.BELOW + 60 + funnelHF - 0.2 * dropH, dropW * 0.35, 0, 0),
    pt(cx, m.BELOW + 60 + funnelHF - 0.2 * dropH, dropW * 0.35, 0, 0),
    pt(cx, funTop2 + funnelHF - 0.2 * dropH, dropW * 0.35, 0, 0),
    pt(cx, funTop3 + funnelHF - 0.2 * dropH, dropW * 0.35, 0, 0),
    pt(cx, spout4 + dropH * 0.5, dropW, 0, 1),
    pt(cx, bigTop + 0.2 * dropH * 0.8, dropW * 0.8, 0, 0),
    pt(cx, bigTop + 0.2 * dropH * 0.8, dropW * 0.8, 0, 0),
    pt(cx, bigTop + 0.2 * dropH * 0.8, dropW * 0.8, 0, 0),
  ];

  /* --- Mishkat bottle (body + cap) -------------------------- */
  const bigBodyTop = bigTop;
  const finalW = d ? 430 : 300;
  const finalSprayH = finalW * CAP_ASPECT;
  const finalSprayTop = d ? 258 : 300;
  const finalBodyTop = finalSprayTop + finalSprayH - 4;
  const bigSprayH = m.bigW * CAP_ASPECT;
  const sprayHiddenTop = m.ABOVE - bigSprayH - 30;

  const bottleBody: TopPt[] = [
    ...rep<TopPt>({ t: m.BELOW + 40, w: m.bigW, o: 1 }, 5),
    { t: bigBodyTop, w: m.bigW, o: 1 },
    { t: bigBodyTop, w: m.bigW, o: 1 },
    { t: finalBodyTop, w: finalW, o: 1 },
  ];
  const bottleSpray: TopPt[] = [
    ...rep<TopPt>({ t: sprayHiddenTop, w: m.bigW, o: 1 }, 6),
    { t: bigBodyTop - bigSprayH + 4, w: m.bigW, o: 1 },
    { t: finalBodyTop - finalSprayH + 4, w: finalW, o: 1 },
  ];

  /* --- wordmark + subline + CTA ------------------------------------ */
  const markY = m.markY;
  centre.mark = [...rep<Pt>(pt(cx, markY - 18, 400, 0, 0), 7), pt(cx, markY, 400, 0, 1)];
  const subY = markY + m.markFsF * 0.72 + m.subFsF * 0.9;
  centre.markSub = [...rep<Pt>(pt(cx, subY - 18, 400, 0, 0), 7), pt(cx, subY, 400, 0, 1)];
  const ctaY = finalBodyTop + finalW * BODY_ASPECT + (d ? 38 : 42);
  centre.cta = [...rep<Pt>(pt(cx, ctaY + 16, 400, 0, 0), 7), pt(cx, ctaY, 400, 0, 1)];

  /* --- headline / dunes / flowers ---------------------------------- */
  const hx = d ? 92 : 22;
  const hy = d ? 311 : 305; // single line: crest cuts across its lower third
  const dunesRestTopF = (m.dunesRestTopPx - m.oy) / m.u;
  const down = m.BELOW - dunesRestTopF + 40;
  const headline = [
    { tx: hx, ty: hy, o: 0.92 },
    ...rep({ tx: hx, ty: hy + down, o: 0.92 }, 7),
  ];
  const dunesTopPx = [m.dunesRestTopPx, ...rep(m.vh + 40 * m.u, 7)];
  const flTopPx = {
    l: [m.flLRestTopPx, ...rep(m.vh + 40 * m.u, 7)],
    r: [m.flRRestTopPx, ...rep(m.vh + 40 * m.u, 7)],
  };

  return {
    centre,
    bottleBody,
    bottleSpray,
    funnelTop,
    headline,
    dunesTopPx,
    flTopPx,
    bgField: [0, 0, 1, 1, 1, 0, 0, 0],
    bgProd: [0, 0, 0, 0, 0, 1, 1, 1],
  };
}

const lerpPt = (a: Pt, b: Pt, t: number): Pt => ({
  x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t),
  r: lerp(a.r, b.r, t), o: lerp(a.o, b.o, t),
});
const lerpTop = (a: TopPt, b: TopPt, t: number): TopPt => ({
  t: lerp(a.t, b.t, t), w: lerp(a.w, b.w, t), o: lerp(a.o, b.o, t),
});

/* ------------------------------------------------------------------ */
/* Component                                                            */
/* ------------------------------------------------------------------ */
export function StoryHome() {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const els = useRef<Record<string, HTMLElement | null>>({});
  const canvasEls = useRef<Record<string, HTMLCanvasElement | null>>({});
  const jumpRef = useRef<(i: number) => void>(() => {});
  const [ready, setReady] = useState(false);
  const product = getProduct("mishkat-signature");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const rootEl: HTMLDivElement = root;
    rootEl.querySelectorAll<HTMLElement>("[data-story]").forEach((el) => {
      const id = el.getAttribute("data-story");
      if (!id) return;
      els.current[id] = el;
      if (el instanceof HTMLCanvasElement) canvasEls.current[id] = el;
    });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    // Settle timing only: touch-only devices get the gentler 220ms idle.
    // A touchscreen laptop still "has" a fine pointer (trackpad/mouse),
    // so it must not fall into the coarse profile — `pointer: coarse`
    // alone misreports hybrids, and browsers disagree on the primary
    // device. Wheel speed itself is now identical for every pointer.
    const touchOnly =
      coarsePointer && !window.matchMedia("(any-pointer: fine)").matches;
    const settleIdleMs = touchOnly ? 220 : 160;

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);

    let disposed = false;
    let rafId = 0;
    let lenis: Lenis | null = null;
    let readyAt: number | null = null;

    const metricsRef: { current: Metrics | null } = { current: null };
    const statesRef: { current: States | null } = { current: null };
    const stepRef = { px: Math.max(320, window.innerHeight * STORY_STEP_FACTOR) };
    const lastWidthRef = { w: window.innerWidth };
    const processed: {
      dunes?: HTMLCanvasElement;
      flowers?: HTMLCanvasElement;
      funnel?: HTMLCanvasElement;
      funnelFull?: HTMLCanvasElement;
    } = {};

    /* ---- metrics ------------------------------------------------- */
    function computeMetrics(): Metrics {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const desk = vw / vh >= 0.9;
      const W = desk ? 1440 : 390;
      const H = desk ? 900 : 844;
      const u = Math.min(vw / W, vh / H);
      const ox = (vw - W * u) / 2;
      const oy = (vh - H * u) / 2;
      const spread = desk ? 1 : clamp((vw / u) / 390 * 0.92, 1, 1.55);
      const BELOW = (vh - oy) / u;
      const ABOVE = -oy / u;
      const hill = desk ? 380 : 338;
      const hillPx = oy + hill * u;
      let dunesHpx = Math.max(
        vw * 0.5625,
        W * u * 0.5625,
        (vh - hillPx) / (1 - CREST) + 2,
      );
      if (!desk) dunesHpx = Math.max(dunesHpx, ((vh - hillPx) / (1 - CREST)) * 1.04);
      const dunesWpx = dunesHpx / 0.5625;
      const dunesRestTopPx = hillPx - CREST * dunesHpx;
      const flWpx = (desk ? 300 : 130) * u;
      const flLHpx = flWpx * (FLOWER_L.h / FLOWER_L.w);
      const flRHpx = flWpx * (FLOWER_R.h / FLOWER_R.w);
      const funW = desk ? 483 : 330;

      const essenceFsF = desk ? 252 : 84;
      const markFsF = desk ? 80 : 54;
      const navBottomPx = navRef.current?.offsetHeight || (desk ? 66 : 84);
      const markY = Math.max(
        desk ? 166 : 215,
        (navBottomPx + 6 - oy) / u + markFsF * 0.62,
      );

      return {
        desk, vw, vh, W, H, u, ox, oy, spread, BELOW, ABOVE, hill,
        headlineFsF: desk ? 148 : 72,
        essenceFsF,
        markFsF,
        labelFsPx: desk ? Math.max(11, 22 * u) : Math.max(11, 14 * u),
        subFsF: desk ? 21 : 15,
        ctaFsF: desk ? 15 : 13,
        funW,
        funnelHF: (funW * FUNNEL_CROP.h) / FUNNEL_CROP.w,
        dunesWpx, dunesHpx, dunesRestTopPx,
        flWpx,
        flLRestTopPx: vh - 0.86 * flLHpx,
        flRRestTopPx: vh - 0.86 * flRHpx,
        flLHpx, flRHpx,
        bigW: desk ? 620 : 360,
        markY,
      };
    }

    /* ---- canvas drawing ------------------------------------------ */
    const dpr = () => clamp(window.devicePixelRatio || 1, 1, 2);

    function drawDunes() {
      const cnv = canvasEls.current.dunes;
      const m = metricsRef.current;
      if (!cnv || !m || !processed.dunes) return;
      const cw = Math.max(2, Math.round(m.dunesWpx * dpr()));
      const ch = Math.max(2, Math.round(m.dunesHpx * dpr()));
      if (cnv.width !== cw || cnv.height !== ch) { cnv.width = cw; cnv.height = ch; }
      cnv.getContext("2d")!.drawImage(processed.dunes, 0, 0, cw, ch);
    }
    function drawFlower(id: "fl_l" | "fl_r", box: typeof FLOWER_L) {
      const cnv = canvasEls.current[id];
      const m = metricsRef.current;
      if (!cnv || !m || !processed.flowers) return;
      const wpx = m.flWpx;
      const hpx = wpx * (box.h / box.w);
      const cw = Math.max(2, Math.round(wpx * dpr()));
      const ch = Math.max(2, Math.round(hpx * dpr()));
      if (cnv.width !== cw || cnv.height !== ch) { cnv.width = cw; cnv.height = ch; }
      cnv.getContext("2d")!.drawImage(
        processed.flowers, box.x, box.y, box.w, box.h, 0, 0, cw, ch,
      );
    }
    function drawFunnel() {
      const cnv = canvasEls.current.funnelCanvas;
      const m = metricsRef.current;
      if (!cnv || !m || !processed.funnel) return;
      const cw = Math.max(2, Math.round(m.funW * m.u * dpr()));
      const ch = Math.max(2, Math.round(m.funnelHF * m.u * dpr()));
      if (cnv.width !== cw || cnv.height !== ch) { cnv.width = cw; cnv.height = ch; }
      cnv.getContext("2d")!.drawImage(processed.funnel, 0, 0, cw, ch);
    }

    /* ---- layout (sizes, fonts, nav vars) -------------------------- */
    function layout() {
      const m = computeMetrics();
      const widthChanged = m.vw !== lastWidthRef.w;
      if (widthChanged) {
        stepRef.px = Math.max(320, m.vh * STORY_STEP_FACTOR);
        lastWidthRef.w = m.vw;
      }
      metricsRef.current = m;
      statesRef.current = buildStates(m);

      if (trackRef.current) trackRef.current.style.height = `${7 * stepRef.px + m.vh}px`;

      // nav custom properties (spec table)
      const n = m.u;
      const navVars: Record<string, string> = m.desk
        ? {
            "--nav-pad-x": `${Math.max(16, (78 * m.vw) / 1440)}px`,
            "--nav-pad-top": `${Math.max(12, 30 * n)}px`,
            "--nav-brand-fs": `${Math.max(18, 30 * n)}px`,
            "--nav-link-fs": `${Math.max(11, 14 * n)}px`,
            "--nav-gap": `${Math.max(14, 40 * n)}px`,
          }
        : {
            "--nav-pad-x": `${Math.max(16, m.vw * 0.055)}px`,
            "--nav-pad-top": `${Math.max(14, 22 * n)}px`,
            "--nav-brand-fs": `${Math.max(18, 22 * n)}px`,
            "--nav-link-fs": `${Math.max(11, 11 * n)}px`,
            "--nav-gap": "8px",
          };
      for (const [k, v] of Object.entries(navVars)) rootEl.style.setProperty(k, v);

      const set = (id: string, prop: string, val: string) => {
        const el = els.current[id];
        if (el) el.style.setProperty(prop, val);
      };
      set("headline", "font-size", `${m.headlineFsF * m.u}px`);
      set("essence", "font-size", `${m.essenceFsF * m.u}px`);
      set("mark", "font-size", `${m.markFsF * m.u}px`);
      set("markSub", "font-size", `${Math.max(11, m.subFsF * m.u)}px`);
      set("cta", "font-size", `${Math.max(11, m.ctaFsF * m.u)}px`);
      INGREDIENTS.forEach(({ id }) => set(`lab_${id}`, "font-size", `${m.labelFsPx}px`));

      // sprite base boxes: 400*u wide, height from aspect-ratio CSS
      INGREDIENTS.forEach(({ id }) => {
        const el = els.current[`ing_${id}`];
        if (el) el.style.width = `${400 * m.u}px`;
      });
      const dropEl = els.current.drop;
      if (dropEl) dropEl.style.width = `${400 * m.u}px`;

      // funnel box
      const funnelEl = els.current.funnel;
      if (funnelEl) {
        funnelEl.style.width = `${m.funW * m.u}px`;
        funnelEl.style.height = `${m.funnelHF * m.u}px`;
      }
      // bottle slices at big width (scaled by transform afterwards)
      const bodyEl = els.current.bottleBody;
      if (bodyEl) {
        bodyEl.style.width = `${m.bigW * m.u}px`;
        bodyEl.style.height = `${m.bigW * BODY_ASPECT * m.u}px`;
      }
      const sprayEl = els.current.bottleSpray;
      if (sprayEl) {
        sprayEl.style.width = `${m.bigW * m.u}px`;
        sprayEl.style.height = `${m.bigW * CAP_ASPECT * m.u}px`;
      }
      // dunes canvas
      const dunesEl = canvasEls.current.dunes;
      if (dunesEl) {
        dunesEl.style.width = `${m.dunesWpx}px`;
        dunesEl.style.height = `${m.dunesHpx}px`;
        dunesEl.style.marginLeft = `${-m.dunesWpx / 2}px`;
      }
      // marigold corners
      const flL = canvasEls.current.fl_l;
      if (flL) { flL.style.width = `${m.flWpx}px`; flL.style.height = `${m.flLHpx}px`; }
      const flR = canvasEls.current.fl_r;
      if (flR) { flR.style.width = `${m.flWpx}px`; flR.style.height = `${m.flRHpx}px`; }

      drawDunes(); drawFlower("fl_l", FLOWER_L); drawFlower("fl_r", FLOWER_R); drawFunnel();
      return widthChanged;
    }

    /* ---- render ---------------------------------------------------- */
    function render(P: number, now: number) {
      const m = metricsRef.current;
      const st = statesRef.current;
      if (!m || !st) return;
      const s = clamp(P, 0, 7);
      const i = Math.min(6, Math.floor(s));
      const f = s - i;

      const sx = (x: number) => (m.desk ? x : m.W / 2 + (x - m.W / 2) * m.spread);
      const px = (xf: number) => m.ox + xf * m.u;
      const py = (yf: number) => m.oy + yf * m.u;

      const placeCentre = (id: string, baseW: number) => {
        const el = els.current[id];
        const arr = st.centre[id];
        if (!el || !arr) return;
        const v = lerpPt(arr[i], arr[i + 1], f);
        el.style.transform =
          `translate3d(${px(sx(v.x))}px,${py(v.y)}px,0) translate(-50%,-50%) ` +
          `rotate(${v.r}deg) scale(${v.w / baseW})`;
        el.style.opacity = `${v.o}`;
        return v;
      };

      INGREDIENTS.forEach(({ id }) => {
        placeCentre(`ing_${id}`, 400);
        placeCentre(`lab_${id}`, 400);
      });
      placeCentre("drop", 400);
      placeCentre("essence", 400);
      placeCentre("mark", 400);
      placeCentre("markSub", 400);
      const ctaV = placeCentre("cta", 400);
      if (ctaV && els.current.cta) {
        els.current.cta.style.pointerEvents = ctaV.o > 0.55 ? "auto" : "none";
      }

      // scroll hint (fades out over the first step)
      const hint = els.current.hint;
      if (hint) hint.style.opacity = `${clamp(1 - s, 0, 1)}`;

      // backgrounds
      const bf = els.current.bgField;
      if (bf) bf.style.opacity = `${lerp(st.bgField[i], st.bgField[i + 1], f)}`;
      const bp = els.current.bgProd;
      if (bp) bp.style.opacity = `${lerp(st.bgProd[i], st.bgProd[i + 1], f)}`;

      // headline (top-left anchored) + load fade
      const headEl = els.current.headline;
      if (headEl) {
        const a = st.headline[i], b = st.headline[i + 1];
        const loadT = readyAt === null ? 0 : easeOut(clamp((now - readyAt) / 450, 0, 1));
        headEl.style.transform =
          `translate3d(${px(a.tx + (b.tx - a.tx) * f)}px,${py(lerp(a.ty, b.ty, f)) + (1 - loadT) * 24}px,0)`;
        headEl.style.opacity = `${lerp(a.o, b.o, f) * loadT}`;
      }

      // dunes (px, centred) + marigolds (px, corners) descend together
      const dunesEl = canvasEls.current.dunes;
      if (dunesEl) {
        dunesEl.style.transform =
          `translate3d(0,${lerp(st.dunesTopPx[i], st.dunesTopPx[i + 1], f)}px,0)`;
      }
      const flL = canvasEls.current.fl_l;
      if (flL) {
        flL.style.transform =
          `translate3d(${-0.06 * m.flWpx}px,${lerp(st.flTopPx.l[i], st.flTopPx.l[i + 1], f)}px,0)`;
      }
      const flR = canvasEls.current.fl_r;
      if (flR) {
        flR.style.transform =
          `translate3d(${m.vw - 0.94 * m.flWpx}px,${lerp(st.flTopPx.r[i], st.flTopPx.r[i + 1], f)}px,0)`;
      }

      // funnel (top-edge anchored, centred)
      const funnelEl = els.current.funnel;
      if (funnelEl) {
        const top = lerp(st.funnelTop[i], st.funnelTop[i + 1], f);
        const cy = top + m.funnelHF / 2;
        funnelEl.style.transform =
          `translate3d(${px(sx(m.W / 2))}px,${py(cy)}px,0) translate(-50%,-50%)`;
        funnelEl.style.opacity = "1";
      }

      // bottle body + spray (top-edge anchored, scaled from big width)
      const placeTop = (id: string, arr: TopPt[], aspect: number) => {
        const el = els.current[id];
        if (!el) return;
        const v = lerpTop(arr[i], arr[i + 1], f);
        const cy = v.t + (v.w * aspect) / 2;
        el.style.transform =
          `translate3d(${px(sx(m.W / 2))}px,${py(cy)}px,0) translate(-50%,-50%) scale(${v.w / m.bigW})`;
        el.style.opacity = `${v.o}`;
      };
      placeTop("bottleBody", st.bottleBody, BODY_ASPECT);
      placeTop("bottleSpray", st.bottleSpray, CAP_ASPECT);
    }

    /* ---- scroll interaction ---------------------------------------- */
    const curP = () => clamp(window.scrollY / Math.max(1, stepRef.px), 0, 7);
    let lastP = 0;
    let moveDir = 1;
    let lastChangeAt = 0;
    let lastWheelAt = 0;
    let pointerDown = false;
    let settling = false;
    let settleDirty = false;

    function jumpTo(state: number) {
      const target = clamp(Math.round(state), 0, 7);
      const y = target * stepRef.px;
      settleDirty = false;
      if (reduced || !lenis) {
        window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
        return;
      }
      const dist = Math.abs(target - curP());
      const dur = clamp(Math.max(0.3, dist * 0.7), 0.3, 5);
      settling = true;
      lenis.scrollTo(y, { duration: dur, easing: easeOut });
      window.setTimeout(() => { settling = false; }, dur * 1000 + 80);
    }
    jumpRef.current = (i: number) => jumpTo(i);

    function settleTarget(P: number): number {
      const fl = Math.floor(P);
      const frac = P - fl;
      if (moveDir > 0) return frac > 0.22 ? Math.min(7, fl + 1) : fl;
      return frac < 0.78 ? fl : Math.min(7, fl + 1);
    }

    function doSettle() {
      const P = curP();
      if (Math.abs(P - Math.round(P)) < 0.001) { settleDirty = false; return; }
      const target = settleTarget(P);
      const y = target * stepRef.px;
      settleDirty = false;
      if (reduced || !lenis) {
        window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
        return;
      }
      const remaining = Math.abs(target - P);
      const dur = Math.max(0.25, remaining * 0.65);
      settling = true;
      lenis.scrollTo(y, { duration: dur, easing: easeOut });
      window.setTimeout(() => { settling = false; }, dur * 1000 + 80);
    }

    const onWheel = () => {
      lastWheelAt = performance.now();
      settleDirty = true;
      settling = false;
    };
    const onPointerDown = () => { pointerDown = true; };
    const onPointerUp = () => { pointerDown = false; lastChangeAt = performance.now(); };
    const onTouchStart = () => { pointerDown = true; settleDirty = true; };
    const onTouchEnd = () => { pointerDown = false; lastChangeAt = performance.now(); };

    const onKey = (e: KeyboardEvent) => {
      const P = curP();
      let target: number | null = null;
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") target = Math.floor(P) + 1;
      else if (e.key === "ArrowUp" || e.key === "PageUp") target = Math.ceil(P) - 1;
      else if (e.key === "Home") target = 0;
      else if (e.key === "End") target = 7;
      if (target === null) return;
      e.preventDefault();
      jumpTo(clamp(target, 0, 7));
    };

    const onResize = () => {
      const prevP = curP();
      const widthChanged = layout();
      if (widthChanged && prevP > 0.001) {
        const y = prevP * stepRef.px;
        if (lenis && !reduced) {
          try { lenis.scrollTo(y, { immediate: true }); } catch { window.scrollTo(0, y); }
        } else window.scrollTo(0, y);
      }
      render(curP(), performance.now());
    };

    /* ---- boot -------------------------------------------------------- */
    layout();

    if (!reduced) {
      lenis = new Lenis({
        // Same wheel profile on every device/browser (touch scrolling is
        // native with syncTouch:false, so phones are unaffected).
        lerp: WHEEL_LERP,
        wheelMultiplier: WHEEL_MULTIPLIER,
        smoothWheel: true,
        syncTouch: false,
        // Normalise line-mode wheel deltas (DOM_DELTA_LINE) to the same
        // ~100px-per-notch travel pixel-mode browsers deliver, instead
        // of Lenis's 16.7px/line which halves the travel. Pixel-mode
        // events (Chrome/Brave/Firefox-as-delivered) pass through.
        virtualScroll: (data) => {
          const event = data.event as WheelEvent;
          if (
            !lenis ||
            lenis.isStopped ||
            event.type !== "wheel" ||
            event.ctrlKey ||
            event.deltaMode !== 1 ||
            event.deltaY === 0
          ) {
            return true;
          }
          event.preventDefault();
          settling = false;
          settleDirty = true;
          lastWheelAt = performance.now();
          const delta = event.deltaY * LINE_HEIGHT_PX * WHEEL_MULTIPLIER;
          lenis.scrollTo(lenis.targetScroll + delta, {
            lerp: WHEEL_LERP,
            programmatic: false,
          });
          return false;
        },
      });
    }

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);

    // Image processing (white keys + funnel) then first paint of canvases
    const processAll = (async () => {
      const [dunesImg, flowersImg, funnelImg, ingrImg] = await Promise.allSettled([
        loadImage(HIGGS(URL_DUNES, 2048)),
        loadImage(HIGGS(URL_FLOWERS, 2048)),
        loadImage(HIGGS(URL_FUNNEL, 1440)),
        loadImage(HIGGS(URL_INGR, 2048)),
      ]);
      if (dunesImg.status === "fulfilled") processed.dunes = whiteKey(canvasFrom(dunesImg.value));
      if (flowersImg.status === "fulfilled") processed.flowers = whiteKey(canvasFrom(flowersImg.value));
      if (funnelImg.status === "fulfilled") {
        const full = canvasFrom(funnelImg.value);
        processed.funnelFull = full;
        const scale = full.width / FUNNEL_CROP.natural;
        const crop = cropCanvas(
          full,
          FUNNEL_CROP.x * scale, FUNNEL_CROP.y * scale,
          FUNNEL_CROP.w * scale, FUNNEL_CROP.h * scale,
        );
        processed.funnel = funnelKey(crop);
      }
      void ingrImg; // sprite background only needs to be warm; canvas not required
      if (!disposed) { layout(); render(curP(), performance.now()); }
    })();

    // Ready: fonts + images, failsafe 2.5 s
    const fontsReady = (async () => {
      try {
        await Promise.all([
          document.fonts.load('800 148px "League Spartan"'),
          document.fonts.load('148px Marcellus'),
          document.fonts.load('80px Marcellus'),
        ]);
      } catch { /* fallback fonts are fine */ }
    })();
    const failsafe = new Promise<void>((r) => window.setTimeout(r, 2500));
    Promise.race([Promise.allSettled([fontsReady, processAll]), failsafe]).then(() => {
      if (disposed) return;
      readyAt = performance.now();
      setReady(true);
    });

    const loop = (now: number) => {
      if (disposed) return;
      if (lenis) lenis.raf(now);
      const y = window.scrollY;
      const P = clamp(y / Math.max(1, stepRef.px), 0, 7);
      if (Math.abs(P - lastP) > 0.0004) {
        moveDir = P > lastP ? 1 : -1;
        lastP = P;
        lastChangeAt = now;
        settleDirty = true;
      }
      // Settle on release (140 ms idle, finger/mouse up)
      if (
        settleDirty && !settling && !pointerDown &&
        now - lastChangeAt > settleIdleMs &&
        (lastWheelAt === 0 || now - lastWheelAt > settleIdleMs)
      ) {
        doSettle();
      }
      render(P, now);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      lenis?.destroy();
    };
  }, []);

  return (
    <div ref={rootRef} className={`story-root${ready ? " is-loaded" : ""}`}>
      <div ref={trackRef} className="story-track" aria-hidden="true" />

      <div className="story-stage" aria-hidden="false">
        <div className="story-bg story-bg-sky" />
        <div data-story="bgField" className="story-bg story-bg-field" />
        <div data-story="bgProd" className="story-bg story-bg-prod" />

        <h1 data-story="headline" className="story-headline">3MEEMS</h1>
        <div data-story="essence" className="story-essence">ESSENCE</div>
        <div data-story="mark" className="story-mark">3MEEMS</div>
        <div data-story="markSub" className="story-mark-sub" lang="ar">
          MISHKAT&nbsp;&nbsp;·&nbsp;&nbsp;مشكاة&nbsp;&nbsp;·&nbsp;&nbsp;EAU DE PARFUM
        </div>

        <canvas data-story="dunes" className="story-dunes" />

        {INGREDIENTS.map(({ id }) => (
          <div key={`ing-${id}`} data-story={`ing_${id}`} className="story-sprite" style={spriteStyle(INGREDIENTS.find((i) => i.id === id)!.box)} />
        ))}
        {INGREDIENTS.map(({ id, label }) => (
          <div key={`lab-${id}`} data-story={`lab_${id}`} className="story-label">{label}</div>
        ))}

        <div data-story="drop" className="story-sprite story-drop" style={spriteStyle(DROP_BOX)} />

        <div data-story="funnel" className="story-funnel">
          <canvas data-story="funnelCanvas" className="story-funnel-canvas" />
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-story="bottleBody" src="/images/mishkat-body.png" alt="Mishkat by 3MEEMS — red perfume bottle with black and gold cap on a marble pedestal" draggable={false} className="story-bottle story-bottle-body" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-story="bottleSpray" src="/images/mishkat-cap.png" alt="" draggable={false} className="story-bottle story-bottle-spray" />

        <canvas data-story="fl_l" className="story-flower" />
        <canvas data-story="fl_r" className="story-flower" />

        <Link
          data-story="cta"
          href="/products/mishkat-signature"
          className="story-cta"
        >
          3MEEMS MISHKAT{product ? ` — ${formatPrice(product.price)}` : ""}
        </Link>

        <div data-story="hint" className="story-hint" aria-hidden="true">
          <span>SCROLL TO DISCOVER</span>
          <span className="story-hint-line" />
        </div>
      </div>

      <p className="sr-only">
        3MEEMS Mishkat — an eau de parfum blending rose, black tea, bergamot,
        cassia, amber and cardamom into a golden essence drop. Scroll to
        watch the notes blend in a glass funnel and fall into the red
        Mishkat bottle.
      </p>

      <nav ref={navRef} className="story-nav" aria-label="3MEEMS story navigation">
        <button type="button" className="story-brand" onClick={() => jumpRef.current(0)} aria-label="3MEEMS — back to start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo-meem.png" alt="" draggable={false} className="story-brand-mark" />
          3MEEMS
        </button>
        <div className="story-nav-links">
          <Link href="/shop">SHOP</Link>
          <Link href="/reviews">REVIEWS</Link>
          <Link href="/about">ABOUT US</Link>
        </div>
      </nav>
    </div>
  );
}
