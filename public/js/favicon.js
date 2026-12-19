// Browser-tab icon: the circular Sathi Sewa logo by default; your own circular profile photo while you are signed in with one.
const DEFAULT = { svg: "/favicon.svg", png: "/favicon-64.png" };
function apply(href, type) {
  document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]').forEach((l) => l.remove());
  const l = document.createElement("link"); l.rel = "icon"; l.type = type; l.href = href; document.head.append(l);
}
export function setFavicon(photoUrl) {
  if (!photoUrl) return apply(DEFAULT.svg, "image/svg+xml");
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas"), n = 64; c.width = c.height = n;
    const g = c.getContext("2d"), side = Math.min(img.naturalWidth, img.naturalHeight);
    g.beginPath(); g.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2); g.clip();               // circle
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, n, n);
    apply(c.toDataURL("image/png"), "image/png");
  };
  img.onerror = () => apply(DEFAULT.svg, "image/svg+xml");
  img.src = photoUrl;
}
