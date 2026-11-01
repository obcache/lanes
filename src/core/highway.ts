/** Logical lane length grows beyond the viewport; projection fits it to the horizon. */
export function highway(width: number, height: number, length: number) {
  const target = height - 75,
    available = Math.max(1, target - 18);
  const depth = available * length,
    perspective = Math.max(0, length - 1);
  const point = (boundary: number, distance: number) => {
    const scale = 1 / (1 + (perspective * Math.max(0, distance)) / depth);
    return {
      x: width / 2 + (boundary / 5 - 0.5) * width * scale,
      y: target - distance * scale,
      scale,
    };
  };
  const laneAt = (x: number, y: number) => {
    const screenDistance = Math.max(0, target - y);
    const divisor = 1 - (screenDistance * perspective) / depth;
    if (divisor <= 0) return -1;
    const distance = screenDistance / divisor;
    if (distance > depth) return -1;
    const left = point(0, distance),
      right = point(5, distance);
    return x < left.x || x >= right.x
      ? -1
      : Math.floor(((x - left.x) / (right.x - left.x)) * 5);
  };
  return { target, depth, point, laneAt };
}
