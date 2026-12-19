// Job photos: shrink in the browser, upload after the job is created, and show them as thumbnails with a full-size viewer.
import { t } from "./i18n.js";

// Longest side 1280px, JPEG; quality is lowered until it fits the server's 400 KB limit.
export const shrinkJpeg = (file) => new Promise((resolve, reject) => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const tryQ = (q) => c.toBlob((b) => {
      if (!b) return reject();
      if (b.size > 380_000 && q > 0.3) return tryQ(q - 0.15);
      resolve(b);
    }, "image/jpeg", q);
    tryQ(0.8);
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(); };
  img.src = url;
});
// Returns how many photos were stored.
export async function uploadJobPhotos(jobId, files) {
  let n = 0;
  for (const f of files.slice(0, 5)) {
    try {
      const blob = await shrinkJpeg(f);
      const r = await fetch(`/api/jobs/${jobId}/photos`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
      if (r.ok) n++;
    } catch {}
  }
  return n;
}

let viewer;
function openViewer(src) {
  if (!viewer) {
    viewer = document.createElement("div"); viewer.className = "photo-viewer"; viewer.hidden = true;
    viewer.innerHTML = '<img alt=""><button type="button" class="pv-close">×</button>';
    viewer.addEventListener("click", () => { viewer.hidden = true; });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !viewer.hidden) { viewer.hidden = true; e.stopPropagation(); } }, true);
    document.body.append(viewer);
  }
  viewer.querySelector("img").src = src;
  viewer.querySelector(".pv-close").setAttribute("aria-label", t("closeDetail"));
  viewer.hidden = false;
}
// A row of thumbnails (nothing at all when the job has no photos).
export function photoStrip(urls) {
  if (!urls || !urls.length) return null;
  const box = document.createElement("div"); box.className = "photo-strip";
  urls.forEach((u, i) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "photo-thumb";
    b.setAttribute("aria-label", `${t("lblPhotos")} ${i + 1}`);
    const im = document.createElement("img"); im.src = u; im.alt = ""; im.loading = "lazy"; b.append(im);
    b.addEventListener("click", (e) => { e.stopPropagation(); openViewer(u); });
    box.append(b);
  });
  return box;
}
