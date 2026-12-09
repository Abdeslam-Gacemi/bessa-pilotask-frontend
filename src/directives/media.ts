import type { Directive } from "vue";
import { trackImageLoading } from "@/components/Editor/RichEditor/imageNode";
import { openImageLightbox } from "@/composables/useImageLightbox";

/**
 * `v-media` on read-only rich text (v-html): images show a shimmer while they
 * download and a quiet placeholder if they fail, instead of popping in, and a
 * click opens them full-screen in the shared lightbox.
 */
function scan(el: HTMLElement): void {
  el.querySelectorAll("img").forEach((img) => {
    trackImageLoading(img);
    if (img.dataset.ptLightbox) return;
    img.dataset.ptLightbox = "1";
    img.style.cursor = "zoom-in";
    img.addEventListener("click", () => {
      // Resolve the image list at click time so it reflects the current content.
      const all = [...el.querySelectorAll("img")];
      const items = all.map((im) => ({ src: im.currentSrc || im.src, alt: im.alt || undefined }));
      openImageLightbox(items, Math.max(0, all.indexOf(img)));
    });
  });
}

export const media: Directive<HTMLElement> = {
  mounted: scan,
  updated: scan,
};

declare module "vue" {
  interface GlobalDirectives {
    vMedia: typeof media;
  }
}
