import { highway } from "./highway";

/** The same inverse projection is used by the game and every lane preview. */
export function projectLaneTexture(
  image: HTMLImageElement,
  width: number,
  height: number,
  length: number,
  dpr: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  const g = canvas.getContext("2d")!,
    { point, depth, target } = highway(width, height, length);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (
    let row = Math.ceil(point(0, depth).y * dpr);
    row < target * dpr;
    row++
  ) {
    const y = row / dpr,
      screenDistance = target - (y + 0.5 / dpr),
      distance =
        screenDistance /
        (1 - (screenDistance * Math.max(0, length - 1)) / depth),
      left = point(0, distance),
      right = point(5, distance),
      sourceY = Math.max(
        0,
        Math.min(
          image.naturalHeight - 1,
          (1 - distance / depth) * image.naturalHeight,
        ),
      );
    g.drawImage(
      image,
      0,
      sourceY,
      image.naturalWidth,
      1,
      left.x,
      y,
      right.x - left.x,
      1 / dpr,
    );
  }
  return canvas;
}
