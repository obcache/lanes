// Original synthetic audio and ID3v2.3 tags, generated in memory for parser/UI tests.
function frame(id, data) {
  const h = Buffer.alloc(10);
  h.write(id);
  h.writeUInt32BE(data.length, 4);
  return Buffer.concat([h, data]);
}
function id3(cover, { syncedLyrics, unsyncedLyrics } = {}) {
  const text = (id, s) =>
    frame(id, Buffer.concat([Buffer.from([3]), Buffer.from(s, "utf8")]));
  const frames = [
    text("TIT2", "Tagged Current"),
    text("TPE1", "ID3 Artist"),
    text("TALB", "Signal Album"),
    text("TRCK", "3/12"),
    text("TYER", "2020"),
  ];
  if (syncedLyrics)
    frames.push(
      frame(
        "SYLT",
        Buffer.concat([
          Buffer.from([3]),
          Buffer.from("eng"),
          Buffer.from([2, 1, 0]),
          ...syncedLyrics.flatMap(([timestamp, text]) => {
            const time = Buffer.alloc(4);
            time.writeUInt32BE(timestamp);
            return [Buffer.from(text + "\0", "utf8"), time];
          }),
        ]),
      ),
    );
  if (unsyncedLyrics)
    frames.push(
      frame(
        "USLT",
        Buffer.concat([
          Buffer.from([3]),
          Buffer.from("eng\0"),
          Buffer.from(unsyncedLyrics, "utf8"),
        ]),
      ),
    );
  if (cover)
    frames.push(
      frame(
        "APIC",
        Buffer.concat([
          Buffer.from([0]),
          Buffer.from("image/png\0"),
          Buffer.from([3, 0]),
          cover,
        ]),
      ),
    );
  const body = Buffer.concat(frames),
    h = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) h[9 - i] = (body.length >>> (7 * i)) & 127;
  return Buffer.concat([h, body]);
}
function chunk(id, bytes) {
  const h = Buffer.alloc(8);
  h.write(id);
  h.writeUInt32LE(bytes.length, 4);
  return Buffer.concat([
    h,
    bytes,
    ...(bytes.length % 2 ? [Buffer.from([0])] : []),
  ]);
}
function toneWav({
  tagged = true,
  cover,
  duration = 8,
  syncedLyrics,
  unsyncedLyrics,
} = {}) {
  const sr = 44100,
    n = Math.floor(sr * duration),
    pcm = Buffer.alloc(n * 2),
    fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0);
  fmt.writeUInt16LE(1, 2);
  fmt.writeUInt32LE(sr, 4);
  fmt.writeUInt32LE(sr * 2, 8);
  fmt.writeUInt16LE(2, 12);
  fmt.writeUInt16LE(16, 14);
  for (let i = 0; i < n; i++) {
    const t = i / sr,
      p = t % 0.5;
    pcm.writeInt16LE(
      Math.round(
        Math.sin(2 * Math.PI * 220 * t) * Math.exp(-p * 28) * 18000 +
          (Math.floor(t) % 3 === 1
            ? Math.sin(2 * Math.PI * 440 * t) * 3000
            : 0),
      ),
      i * 2,
    );
  }
  const chunks = [chunk("fmt ", fmt), chunk("data", pcm)];
  if (tagged)
    chunks.push(chunk("id3 ", id3(cover, { syncedLyrics, unsyncedLyrics })));
  const body = Buffer.concat(chunks),
    head = Buffer.alloc(12);
  head.write("RIFF");
  head.writeUInt32LE(body.length + 4, 4);
  head.write("WAVE", 8);
  return Buffer.concat([head, body]);
}
module.exports = { toneWav, id3 };
