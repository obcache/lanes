import { parseAudioTags } from "./metadata-parser";
self.onmessage = async (event: MessageEvent<Blob>) => {
  try {
    self.postMessage({ result: await parseAudioTags(event.data) });
  } catch {
    self.postMessage({ error: "Tags could not be read from this file." });
  }
};
