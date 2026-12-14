import { Capacitor } from "@capacitor/core";
import { safeDownloadUrl } from "@/services/downloadUrl";
import type { Attachment } from "@/types/models";

/**
 * Opens or downloads an attachment. In a browser: a new tab (pictures, PDF) or
 * a download. In the phone app: saved to the app cache, then the system share
 * sheet ("Open with…", save, send) — WebViews cannot show PDFs or Office files.
 */
export async function openAttachment(attachment: Attachment, mode: "view" | "download" = "view"): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const { path } = await Filesystem.downloadFile({
      url: safeDownloadUrl(attachment.download_url),
      path: `attachments/${attachment.id}/${attachment.name}`,
      directory: Directory.Cache,
      recursive: true,
    });
    const uri = path ? (path.startsWith("file:") || path.startsWith("content:") ? path : `file://${path}`) : null;
    if (uri) await Share.share({ title: attachment.name, files: [uri] }).catch(() => undefined);
    return;
  }

  if (mode === "view" && attachment.opens_inline) {
    window.open(safeDownloadUrl(attachment.url), "_blank", "noopener");
    return;
  }
  const link = document.createElement("a");
  link.href = safeDownloadUrl(attachment.download_url);
  link.rel = "noopener";
  link.download = attachment.name;
  document.body.append(link);
  link.click();
  link.remove();
}

/** File name for a picture URL: its last path segment, or a dated fallback. */
function nameFromUrl(src: string, fallback: string): string {
  try {
    const last = decodeURIComponent(new URL(src, location.href).pathname.split("/").pop() ?? "");
    if (/\.[a-z0-9]{2,5}$/i.test(last)) return last;
  } catch {
    // data: URLs and the like
  }
  return fallback;
}

/**
 * Save a picture shown in the lightbox (inline images in descriptions and
 * comments). Browser: fetched as a blob so `download` works across origins,
 * falling back to a plain link. Phone app: cached, then the share sheet.
 */
export async function downloadImage(src: string, alt?: string): Promise<void> {
  const base = (alt || "image").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
  const name = nameFromUrl(src, `${base}.jpg`);

  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const { path } = await Filesystem.downloadFile({
      url: safeDownloadUrl(src),
      path: `images/${Date.now()}-${name}`,
      directory: Directory.Cache,
      recursive: true,
    });
    const uri = path ? (path.startsWith("file:") || path.startsWith("content:") ? path : `file://${path}`) : null;
    if (uri) await Share.share({ title: name, files: [uri] }).catch(() => undefined);
    return;
  }

  const link = document.createElement("a");
  link.rel = "noopener";
  link.download = name;
  let objectUrl: string | null = null;
  try {
    const response = await fetch(safeDownloadUrl(src));
    if (!response.ok) throw new Error(String(response.status));
    objectUrl = URL.createObjectURL(await response.blob());
    link.href = objectUrl;
  } catch {
    // CORS or network: let the browser handle the link itself.
    link.href = safeDownloadUrl(src);
    link.target = "_blank";
  }
  document.body.append(link);
  link.click();
  link.remove();
  if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl!), 10_000);
}
