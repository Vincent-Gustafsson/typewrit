const WIDTH = 400;

/** Page 1 of typst.ts's SVG (all pages in one) as a small PNG */
export async function pageOnePng(source: string): Promise<Blob | undefined> {
  const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg') return;
  const pages = [...root.children].filter((e) => e.classList.contains('typst-page'));
  if (!pages.length) return;
  for (const p of pages.slice(1)) p.remove();
  const w = Number(pages[0].getAttribute('data-page-width'));
  const h = Number(pages[0].getAttribute('data-page-height'));
  if (!w || !h) return;
  // The invisible text layer for selecting text; it would taint the canvas
  root.querySelectorAll('foreignObject').forEach((e) => e.remove());
  pages[0].removeAttribute('transform');
  const height = Math.round((WIDTH * h) / w);
  root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  root.setAttribute('width', String(WIDTH));
  root.setAttribute('height', String(height));

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((ok, fail) => {
      img.onload = ok;
      img.onerror = fail;
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, WIDTH, height);
    ctx.drawImage(img, 0, 0, WIDTH, height);
    return await new Promise<Blob | undefined>((r) => canvas.toBlob((b) => r(b ?? undefined), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
