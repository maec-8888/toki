/* ============================================================
   TOKI — scroll engine
   base: zubair-trabzada/scroll-cinematic (canvas frame-sequence scrub + Lenis)
   強化: scrollイベント駆動の併用・viewport0ガード・欠番耐性・
         進捗バー/フレーム表示の配線・reduced-motion対応
   （罠の出典: .claude/skills/3d-scroll-website.md「実装の罠」）
   ============================================================ */

const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function initScrub(cfg) {
  const section = document.querySelector(cfg.section);
  const canvas = section.querySelector("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const lines = [...section.querySelectorAll(".line")];
  const progressFill = section.querySelector(".progress-fill");
  const hudFrame = section.querySelector(".hud-frame");
  const bgFill = cfg.bg || "#0B0906";

  const images = [];
  let firstDrawn = false;
  for (let i = 0; i < cfg.frameCount; i++) {
    const img = new Image();
    img.src = cfg.framePath(i + 1);
    img.onload = () => {
      /* 未ロードでスキップされたフレームは、届いた瞬間に描き直す */
      if (!firstDrawn) { firstDrawn = true; if (current < 0) draw(0); }
      if (i === current) draw(i);
    };
    img.onerror = () => {}; /* 欠番はdraw側でスキップ */
    images[i] = img;
  }

  let current = -1;

  function draw(index) {
    const img = images[index];
    if (!img || !img.complete || !img.naturalWidth) return;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const ir = img.naturalWidth / img.naturalHeight, cr = cw / ch;
    let dw, dh, dx, dy;
    if (ir > cr) { dh = ch; dw = ch * ir; dx = (cw - dw) / 2; dy = 0; }
    else { dw = cw; dh = cw / ir; dx = 0; dy = (ch - dh) / 2; }
    ctx.fillStyle = bgFill;
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  function resize() {
    /* 非表示状態の0×0リサイズは描画バッファ全消去になるので無視する */
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.clientWidth * dpr;
    canvas.height = canvas.clientHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(current < 0 ? 0 : current);
  }

  function update() {
    const rect = section.getBoundingClientRect();
    if (rect.bottom < -window.innerHeight || rect.top > window.innerHeight * 2) return;
    const scrollable = rect.height - window.innerHeight;
    if (scrollable <= 0) return;
    const p = Math.min(Math.max(-rect.top / scrollable, 0), 1);
    const idx = Math.min(cfg.frameCount - 1, Math.floor(p * (cfg.frameCount - 1)));
    if (idx !== current) {
      current = idx;
      draw(idx);
      if (hudFrame) {
        hudFrame.textContent =
          String(idx + 1).padStart(3, "0") + " / " + String(cfg.frameCount).padStart(3, "0");
      }
    }
    if (progressFill) progressFill.style.width = (p * 100).toFixed(2) + "%";
    for (const el of lines) {
      const a = parseFloat(el.dataset.in), b = parseFloat(el.dataset.out);
      const mid = (a + b) / 2, half = (b - a) / 2;
      let o = 1 - Math.abs(p - mid) / half;
      o = Math.max(0, Math.min(1, o));
      el.style.opacity = o.toFixed(3);
      const shift = REDUCED ? 0 : (1 - o) * 30;
      el.style.transform = el.classList.contains("craft-line")
        ? `translateY(calc(-50% + ${shift}px))`
        : `translate(-50%, calc(-50% + ${shift}px))`;
    }
  }

  window.addEventListener("resize", resize);
  resize();
  return { update, resize };
}

function animateCount(el) {
  const target = parseFloat(el.dataset.count), suffix = el.dataset.suffix || "";
  if (REDUCED) { el.textContent = target + suffix; return; }
  const dur = 1500, t0 = performance.now();
  function step(t) {
    const k = Math.min((t - t0) / dur, 1), eased = 1 - Math.pow(1 - k, 3);
    el.textContent =
      (target % 1 === 0 ? Math.round(target * eased) : (target * eased).toFixed(1)) + suffix;
    if (k < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

document.addEventListener("DOMContentLoaded", () => {
  const scrubs = (window.SCRUB_SECTIONS || [])
    .filter((c) => document.querySelector(c.section))
    .map(initScrub);

  const updateAll = () => scrubs.forEach((s) => s.update());

  /* Lenis（reduced-motion時はネイティブスクロールのまま） */
  if (!REDUCED && window.Lenis) {
    const lenis = new Lenis({ lerp: 0.085, smoothWheel: true });
    window.__lenis = lenis;
    function raf(t) { lenis.raf(t); updateAll(); requestAnimationFrame(raf); }
    requestAnimationFrame(raf);
  }
  /* rAFが止まる環境（非表示タブ・プレビューパネル）でも描けるように
     scrollイベント駆動を常に併設する */
  window.addEventListener("scroll", updateAll, { passive: true });
  window.addEventListener("resize", updateAll);
  updateAll();

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add("in");
        if (e.target.classList.contains("stat-num")) animateCount(e.target);
        io.unobserve(e.target);
      });
    },
    { threshold: 0.25 }
  );
  document.querySelectorAll(".reveal, .stat-num").forEach((el) => io.observe(el));

  const onScroll = () => {
    document.querySelectorAll(".scroll-hint").forEach(
      (h) => (h.style.opacity = window.scrollY > 60 ? "0" : "1")
    );
  };
  window.addEventListener("scroll", onScroll, { passive: true });
});
