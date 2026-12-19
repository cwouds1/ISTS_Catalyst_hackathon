// Profile photo helpers: shrink to a 512px square JPEG in the browser, then upload / remove.
export const toJpeg = (file) => new Promise((resolve, reject) => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const side = Math.min(img.naturalWidth, img.naturalHeight), size = Math.min(512, side);
    const c = document.createElement("canvas"); c.width = c.height = size;
    c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    URL.revokeObjectURL(url);
    c.toBlob((b) => (b ? resolve(b) : reject()), "image/jpeg", 0.85);
  };
  img.onerror = reject; img.src = url;
});
// Returns { ok, avatar_url } or { ok:false, code }
export async function uploadPhoto(file) {
  if (!file || !file.type.startsWith("image/")) return { ok: false, code: "bad_image" };
  try {
    const blob = await toJpeg(file);
    const r = await fetch("/api/avatar", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, ...j };
  } catch { return { ok: false, code: "bad_image" }; }
}
export async function removePhoto() {
  const r = await fetch("/api/avatar", { method: "DELETE" });
  return { ok: r.ok };
}
