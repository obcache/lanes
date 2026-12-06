import type { AudioTags } from "./metadata-parser";
import { readImage } from "./images";

export async function readAudioMetadata(file: Blob) {
  const tags = await new Promise<AudioTags>((resolve, reject) => {
    const worker = new Worker(
      new URL("./metadata.worker.ts", import.meta.url),
      { type: "module" },
    );
    const done = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const timer = setTimeout(() => {
      done();
      reject(Error("Metadata reading timed out."));
    }, 30000);
    worker.onmessage = (e) => {
      done();
      e.data.error ? reject(Error(e.data.error)) : resolve(e.data.result);
    };
    worker.onerror = () => {
      done();
      reject(Error("Tags could not be read from this file."));
    };
    worker.postMessage(file);
  });
  if (tags.picture) {
    try {
      tags.metadata.albumArt = await readImage(
        new Blob([new Uint8Array(tags.picture.data)], {
          type: tags.picture.format,
        }),
        true,
      );
    } catch {
      /* Unsupported artwork must not block a playable import or other tags. */
    }
  }
  return { title: tags.title, artist: tags.artist, metadata: tags.metadata, embeddedLyrics: tags.embeddedLyrics };
}
