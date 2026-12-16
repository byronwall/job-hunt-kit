// Landing page behavior: header hairline, copy buttons, the demo guard, links into the demo, and the
// screenshot lightbox.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// The header gets its hairline only after the page scrolls.
const header = $(".top");
const onScroll = () => header.classList.toggle("scrolled", scrollY > 4);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// Copy buttons keep their width; "Copied" swaps the label only.
for (const b of $$("[data-copy]")) {
  b.addEventListener("click", async () => {
    await navigator.clipboard.writeText($(b.dataset.copy).textContent.trim());
    b.textContent = "Copied";
    b.classList.add("done");
    clearTimeout(b._t);
    b._t = setTimeout(() => {
      b.textContent = "Copy";
      b.classList.remove("done");
    }, 1400);
  });
}

// The demo frame: the wheel scrolls the page until the visitor clicks into the app.
// The guard comes back when the pointer leaves the frame or on Esc.
const demo = $("#demo");
const frame = $("iframe", demo);
const guard = $(".demo-guard", demo);
const arm = () => demo.classList.remove("live");
guard.addEventListener("click", () => {
  demo.classList.add("live");
  frame.focus();
});
demo.addEventListener("mouseleave", arm);
addEventListener("keydown", (e) => e.key === "Escape" && arm());
frame.addEventListener("load", () => frame.contentWindow.addEventListener("keydown", (e) => e.key === "Escape" && arm()));

// "See it in the demo" moves the frame to that page and scrolls to it. On a phone, the link opens
// the full-window demo instead.
for (const a of $$("[data-demo]")) {
  a.addEventListener("click", (e) => {
    if (matchMedia("(max-width: 860px)").matches) return;
    e.preventDefault();
    const w = frame.contentWindow;
    const base = new URL(frame.getAttribute("src"), location.href).pathname.replace(/\/$/, "");
    w.history.pushState(null, "", base + a.dataset.demo);
    w.dispatchEvent(new PopStateEvent("popstate"));
    demo.classList.add("live");
    demo.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "end" });
  });
}

// Lightbox: opens fitted to the window, a click zooms in at that point, a drag pans,
// arrows step between screenshots, Esc or a click outside the image closes it.
const shots = $$("[data-shot]");
const box = $(".lightbox");
const stage = $(".lb-stage", box);
const img = $("img", stage);
const title = $(".lb-title", box);
let at = 0;
let opener = null;
let view = { s: 1, x: 0, y: 0, fit: 1 };
const apply = () => {
  img.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
  stage.classList.toggle("zoomed", view.s > view.fit + 0.001);
};
const fit = () => {
  const W = stage.clientWidth - 32;
  const H = stage.clientHeight - 32;
  const w = img.naturalWidth || 1;
  const h = img.naturalHeight || 1;
  const s = Math.min(W / w, H / h, 2);
  view = { s, fit: s, x: (stage.clientWidth - w * s) / 2, y: (stage.clientHeight - h * s) / 2 };
  apply();
};
const zoomAt = (s, cx, cy) => {
  const r = stage.getBoundingClientRect();
  const px = cx - r.left;
  const py = cy - r.top;
  view.x = px - ((px - view.x) / view.s) * s;
  view.y = py - ((py - view.y) / view.s) * s;
  view.s = s;
  apply();
};
const show = (i) => {
  at = (i + shots.length) % shots.length;
  const src = $("img", shots[at]);
  title.textContent = `${at + 1} of ${shots.length} · ${src.alt}`;
  img.alt = src.alt;
  img.onload = fit;
  img.src = src.currentSrc || src.src;
  if (img.complete) fit();
};
shots.forEach((b, i) =>
  b.addEventListener("click", () => {
    opener = b;
    box.showModal();
    show(i);
    $(".lb-close", box).focus();
  }),
);
const close = () => box.close();
box.addEventListener("close", () => opener?.focus());
$(".lb-close", box).addEventListener("click", close);
$(".lb-actual", box).addEventListener("click", () => {
  const r = stage.getBoundingClientRect();
  zoomAt(1, r.left + r.width / 2, r.top + r.height / 2);
});
box.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") show(at + 1);
  if (e.key === "ArrowLeft") show(at - 1);
});
addEventListener("resize", () => box.open && fit());
let drag = null;
stage.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (!drag || view.s <= view.fit + 0.001) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  if (!drag.moved) return;
  stage.classList.add("dragging");
  view.x = drag.vx + dx;
  view.y = drag.vy + dy;
  apply();
});
stage.addEventListener("pointerup", (e) => {
  stage.classList.remove("dragging");
  const d = drag;
  drag = null;
  if (d?.moved) return;
  const r = img.getBoundingClientRect();
  const onImage = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  if (!onImage) return close();
  if (view.s > view.fit + 0.001) fit();
  else zoomAt(Math.min(2 * view.fit, Math.max(1.5 * view.fit, 1)), e.clientX, e.clientY);
});
