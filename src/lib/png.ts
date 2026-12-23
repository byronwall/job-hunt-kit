// Draw one element as a PNG in the browser: its clone and the page's own CSS go into an SVG, then onto a canvas.
// Loaded images are drawn straight onto the canvas, because an SVG image does not wait for the images in it.
// Buttons do nothing in a picture, so they are left out.

export async function toPng(el: HTMLElement, scale = 2): Promise<Blob> {
  // A lazy image below the fold has not loaded yet. One that fails is left out.
  await Promise.all(
    [...el.querySelectorAll("img")].map((i) => {
      i.loading = "eager";
      return i.decode().catch(() => {});
    }),
  );
  const w = el.clientWidth;
  // To the end of the content: the element can be taller, to fill the window.
  const end = el.lastElementChild!.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop;
  const h = Math.ceil(end + parseFloat(getComputedStyle(el).paddingBottom));
  const copy = el.cloneNode(true) as HTMLElement;
  copy.style.cssText += `;width:${w}px;height:${h}px;box-sizing:border-box;overflow:hidden;background:#fff`;
  for (const b of copy.querySelectorAll<HTMLElement>("button, img")) b.style.visibility = "hidden";
  for (const b of copy.querySelectorAll("[data-no-png]")) b.remove();
  const style = document.createElement("style");
  // The SVG keeps the window's width for media queries. Its height is the element's, so vh is fixed here.
  // Use the source text: cssRules loses a font shorthand that holds a var().
  const css = await Promise.all([...document.styleSheets].map((s) => (s.href ? fetch(s.href).then((r) => r.text()) : (s.ownerNode?.textContent ?? ""))));
  style.textContent = css.join("\n").replace(/\b([\d.]+)vh\b/g, (_, n) => `${(n * innerHeight) / 100}px`);
  const body = document.createElement("body");
  body.append(style, copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${innerWidth}" height="${h}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(body)}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();

  const canvas = document.createElement("canvas");
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  const at = el.getBoundingClientRect();
  for (const i of el.querySelectorAll("img")) {
    if (!i.naturalWidth) continue;
    const box = i.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(i).paddingLeft);
    // object-fit: contain, inside the padding.
    const k = Math.min((box.width - 2 * pad) / i.naturalWidth, (box.height - 2 * pad) / i.naturalHeight);
    const [iw, ih] = [i.naturalWidth * k, i.naturalHeight * k];
    ctx.drawImage(i, box.x - at.x + el.scrollLeft + (box.width - iw) / 2, box.y - at.y + el.scrollTop + (box.height - ih) / 2, iw, ih);
  }
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("The image is empty"))), "image/png"));
}
