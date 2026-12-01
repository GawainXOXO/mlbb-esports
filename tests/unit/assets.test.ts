import { describe, expect, it } from "vitest";
import { resolveImageUrl, sniffImage } from "../../lib/ingest/assets";

describe("ikon", () => {
  it("membuka URL proksi wsrv.nl ke URL asli", () => {
    const url = resolveImageUrl(
      "https://wsrv.nl/?url=https%3A%2F%2Fmlbb-image.scoregg.com%2Fequip%2F3431.png",
    );
    expect(url?.href).toBe("https://mlbb-image.scoregg.com/equip/3431.png");
    expect(resolveImageUrl("https://wsrv.nl/?url=ik.imagekit.io/x/a.png")?.hostname).toBe("ik.imagekit.io");
  });

  it("menolak host asing dan http", () => {
    expect(resolveImageUrl("https://evil.example/a.png")).toBeNull();
    expect(resolveImageUrl("http://cdn.id-mpl.com/a.png")).toBeNull();
    expect(resolveImageUrl("https://wsrv.nl/?url=https%3A%2F%2Fevil.example%2Fa.png")).toBeNull();
    expect(resolveImageUrl("bukan url")).toBeNull();
  });

  it("mengenali jenis gambar dari byte, bukan dari nama", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
    expect(sniffImage(webp)).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg xmlns="))).toBeNull();
  });
});
