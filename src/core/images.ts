import { useEffect, useState } from "react";

/** Keep large data URLs in JSON, but small, revocable URLs in CSS variables. */
export function useImageUrl(data: string) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!data) {
      setUrl("");
      return;
    }
    const match =
      /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!match) {
      setUrl("");
      return;
    }
    try {
      const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
      const next = URL.createObjectURL(new Blob([bytes], { type: match[1] }));
      setUrl(next);
      return () => URL.revokeObjectURL(next);
    } catch {
      // A malformed manually restored image must not make the workspace unusable.
      setUrl("");
    }
  }, [data]);
  return url;
}

export async function readImage(
  file: Blob,
  thumbnail = false,
): Promise<string> {
  if (
    file.size > 5 * 1024 * 1024 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error("Choose a PNG, JPEG, or WebP image smaller than 5 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    if (
      bitmap.width < 16 ||
      bitmap.height < 16 ||
      bitmap.width > 4096 ||
      bitmap.height > 4096
    )
      throw Error("Choose an image between 16 and 4096 pixels per side.");
    let image: Blob = file;
    if (thumbnail) {
      const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height)),
        canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas
        .getContext("2d")!
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      image = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) =>
            b ? resolve(b) : reject(Error("Image could not be resized.")),
          "image/webp",
          0.82,
        ),
      );
    }
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(Error("Image could not be read."));
      reader.readAsDataURL(image);
    });
    if (thumbnail && data.length > 1_000_000)
      throw Error("Choose a simpler image for this thumbnail.");
    return data;
  } finally {
    bitmap.close();
  }
}
