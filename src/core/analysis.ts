import FFT from "fft.js";
import {
  difficulties,
  laneCounts,
  type Chart,
  type Difficulty,
} from "../shared/model";
export type Onset = {
  time: number;
  strength: number;
  band: number;
  duration?: number;
};
/** Attack timing comes from locally normalized wave envelopes. The spectrum is
 * supporting evidence, and supplies instrument bands and sustain tails. */
export function analyze(samples: Float32Array, sampleRate: number) {
  const size = 1024,
    hop = 256,
    fft = new FFT(size),
    spectrum = fft.createComplexArray(),
    frame = new Float32Array(size),
    previous = new Float32Array(size / 2);
  const attacks: number[][] = [];
  const lowAlpha = 1 - Math.exp((-2 * Math.PI * 180) / sampleRate);
  const highAlpha = 1 - Math.exp((-2 * Math.PI * 2200) / sampleRate);
  let low = 0,
    highLow = 0,
    highLow2 = 0;
  for (let start = 0; start < samples.length; start += hop) {
    const sums = [0, 0, 0];
    const end = Math.min(start + hop, samples.length);
    for (let j = start; j < end; j++) {
      const value = samples[j];
      low += lowAlpha * (value - low);
      highLow += highAlpha * (value - highLow);
      const high = value - highLow;
      highLow2 += highAlpha * (high - highLow2);
      sums[0] += value * value;
      sums[1] += low * low;
      sums[2] += (high - highLow2) ** 2;
    }
    attacks.push(sums.map((n) => Math.sqrt(n / (end - start))));
  }
  const floors = [0, 1, 2].map((band) =>
    Math.max(
      1e-8,
      attacks.reduce((max, row) => Math.max(max, row[band]), 0) * 0.001,
    ),
  );
  const rises = attacks.map((row, i) => {
    if (i === 0) return 0;
    return Math.max(
      ...row.map((value, band) => {
        const before = attacks.slice(Math.max(0, i - 4), i);
        const baseline =
          before.reduce((sum, v) => sum + v[band], 0) / before.length;
        return Math.max(
          0,
          Math.log((value + floors[band]) / (baseline + floors[band])),
        );
      }),
    );
  });
  const flux: number[] = [],
    bands: number[] = [],
    envelopes: number[][] = [];
  for (let start = 0; start + size < samples.length; start += hop) {
    for (let j = 0; j < size; j++)
      frame[j] =
        samples[start + j] *
        (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (size - 1)));
    fft.realTransform(spectrum, frame);
    let novelty = 0;
    const energy = [0, 0, 0, 0, 0],
      sustained = [0, 0, 0, 0, 0];
    for (let k = 1; k < size / 2; k++) {
      const magnitude = Math.log1p(
        Math.hypot(spectrum[2 * k], spectrum[2 * k + 1]),
      );
      const change = Math.max(0, magnitude - previous[k]);
      previous[k] = magnitude;
      novelty += change;
      const hz = (k * sampleRate) / size;
      const band =
        hz < 180 ? 0 : hz < 500 ? 1 : hz < 1500 ? 2 : hz < 4000 ? 3 : 4;
      energy[band] += change;
      sustained[band] += magnitude * magnitude;
    }
    flux.push(novelty);
    bands.push(energy.indexOf(Math.max(...energy)));
    envelopes.push(sustained);
  }
  const novelty = rises.map((rise, i) => {
    const spectral = flux[Math.max(0, i - 2)] ?? 0;
    const local = flux.slice(Math.max(0, i - 26), i + 23);
    const mean =
      local.reduce((sum, value) => sum + value, 0) / Math.max(1, local.length);
    return rise < 0.16
      ? 0
      : rise * 0.85 + Math.min(3, spectral / Math.max(0.1, mean)) * 0.15;
  });
  const candidates: Onset[] = [];
  for (let i = 1; i < novelty.length - 1; i++) {
    const neighborhood = novelty.slice(
      Math.max(0, i - 24),
      Math.min(novelty.length, i + 25),
    );
    const mean = neighborhood.reduce((a, b) => a + b, 0) / neighborhood.length;
    if (
      novelty[i] > Math.max(0.35, mean * 1.5) &&
      novelty[i] >= novelty[i - 1] &&
      novelty[i] > novelty[i + 1]
    ) {
      // Find the first meaningful rise within the detected hop. Do not quantize
      // to an estimated BPM: swing and off-beat accents keep their real timing.
      const hopStart = i * hop;
      let sample = hopStart,
        largest = 0;
      for (
        let j = hopStart;
        j < Math.min(hopStart + hop, samples.length);
        j++
      ) {
        const change =
          Math.abs(samples[j]) - Math.abs(samples[Math.max(0, j - 1)]);
        if (change > largest) {
          largest = change;
          sample = j;
        }
      }
      candidates.push({
        time: sample / sampleRate,
        strength: novelty[i],
        band: bands[Math.max(0, i - 2)] ?? 0,
      });
    }
  }
  const onsets = strongestPeaks(candidates, 0.075);
  // Follow energy in the onset's frequency band until decay or the next attack.
  // This makes holds follow sustained sounds rather than an arbitrary beat grid.
  for (let j = 0; j < onsets.length; j++) {
    const onset = onsets[j],
      start = Math.max(
        0,
        Math.round((onset.time * sampleRate - size / 2) / hop),
      );
    const peak = Math.max(
      ...envelopes.slice(start, start + 7).map((v) => v[onset.band]),
    );
    let end = start + 1;
    const nextAttack =
      onsets
        .slice(j + 1, j + 30)
        .find((n) => n.band === onset.band && n.strength > onset.strength * 0.6)
        ?.time ?? Infinity;
    while (
      end < envelopes.length &&
      ((end - start) * hop) / sampleRate < 2.5 &&
      (end * hop + size / 2) / sampleRate < nextAttack - 0.05
    ) {
      const energy =
        envelopes.slice(end, end + 4).reduce((a, v) => a + v[onset.band], 0) /
        4;
      if (end > start + 7 && energy < peak * 0.25) break;
      end++;
    }
    const duration = ((end - start) * hop) / sampleRate - 0.08;
    const bounded = Math.min(
      duration,
      samples.length / sampleRate - onset.time,
    );
    if (bounded >= 0.4) onset.duration = Math.floor(bounded * 10000) / 10000;
  }
  const votes = new Map<number, number>();
  for (let i = 0; i < onsets.length; i++)
    for (let j = i + 1; j < Math.min(i + 10, onsets.length); j++) {
      const interval = onsets[j].time - onsets[i].time;
      if (interval < 0.2 || interval > 3) continue;
      let bpm = 60 / interval;
      while (bpm < 80) bpm *= 2;
      while (bpm > 180) bpm /= 2;
      const bucket = Math.round(bpm);
      votes.set(bucket, (votes.get(bucket) || 0) + 1 / (j - i));
    }
  const bpm = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  return { onsets, bpm, charts: makeCharts(onsets) };
}
/** Retain the strongest attack in each exclusion window, rather than letting
 * a faint pickup displace the beat immediately after it. */
function strongestPeaks(onsets: Onset[], gap: number) {
  const bins = new Map<number, Onset>();
  for (const onset of [...onsets].sort(
    (a, b) => b.strength - a.strength || a.time - b.time,
  )) {
    const bin = Math.floor(onset.time / gap);
    if (
      [-1, 0, 1].some((offset) => {
        const neighbor = bins.get(bin + offset);
        return neighbor && Math.abs(neighbor.time - onset.time) < gap - 1e-7;
      })
    )
      continue;
    bins.set(bin, onset);
  }
  return [...bins.values()].sort((a, b) => a.time - b.time);
}
export function makeCharts(onsets: Onset[]): Record<Difficulty, Chart> {
  const gaps = { beginner: 0.48, normal: 0.28, expert: 0.15, pro: 0.09 };
  const strengths = onsets.map((n) => n.strength).sort((a, b) => a - b);
  const thresholds = {
    beginner: strengths[Math.floor(strengths.length * 0.4)] || 0,
    normal: strengths[Math.floor(strengths.length * 0.15)] || 0,
    expert: 0,
    pro: 0,
  };
  const holdGaps = { beginner: 1.4, normal: 1, expert: 0.65, pro: 0.45 };
  const holdQuantiles = { beginner: 0.85, normal: 0.7, expert: 0.6, pro: 0.5 };
  const chordGaps = { beginner: Infinity, normal: 2.2, expert: 1.15, pro: 0.7 };
  return Object.fromEntries(
    difficulties.map((difficulty) => {
      const notes: Chart["notes"] = [];
      let lastChord = -10,
        lastHoldAccent = -10,
        previousLane = -1;
      const ends = [-1, -1, -1, -1, -1];
      const holdEnds = [-1, -1, -1, -1, -1];
      const selected = strongestPeaks(
        onsets.filter(
          (n) =>
            Number.isFinite(n.time) &&
            n.time >= 0 &&
            n.strength >= thresholds[difficulty],
        ),
        gaps[difficulty],
      );
      for (const [i, onset] of selected.entries()) {
        if (notes.length >= 49997) break;
        const holding = holdEnds.some((end) => end > onset.time);
        if (
          holding &&
          (onset.time - lastHoldAccent < holdGaps[difficulty] ||
            onset.strength <
              (strengths[
                Math.floor(strengths.length * holdQuantiles[difficulty])
              ] ?? 0))
        )
          continue;
        let lane = (onset.band + i) % laneCounts[difficulty];
        if (lane === previousLane) lane = (lane + 1) % laneCounts[difficulty];
        let attempts = 0;
        while (
          ends[lane] + 0.12 > onset.time &&
          attempts++ < laneCounts[difficulty]
        )
          lane = (lane + 1) % laneCounts[difficulty];
        if (ends[lane] + 0.12 > onset.time) continue;
        const accent =
          onset.strength >=
          (strengths[Math.floor(strengths.length * 0.65)] ?? 0);
        const chord =
          !holding &&
          accent &&
          (!onset.duration || onset.duration < 1) &&
          onset.time - lastChord >= chordGaps[difficulty] &&
          (i % 3 !== 1 || !onset.duration);
        const duration =
          !holding && !chord && onset.duration
            ? Math.min(onset.duration, difficulty === "beginner" ? 1.5 : 2.5)
            : undefined;
        const time = Math.floor(onset.time * 10000) / 10000;
        notes.push({ time, lane, ...(duration ? { duration } : {}) });
        ends[lane] = time + (duration || 0);
        if (duration) {
          holdEnds[lane] = ends[lane];
          lastHoldAccent = time;
        } else if (holding) lastHoldAccent = time;
        previousLane = lane;
        if (chord) {
          let added = 0;
          const extras =
            difficulty === "pro" &&
            i % 4 === 0 &&
            onset.strength >=
              (strengths[Math.floor(strengths.length * 0.9)] ?? 0)
              ? 2
              : 1;
          for (
            let offset = 2;
            offset < laneCounts[difficulty] + 2 && added < extras;
            offset++
          ) {
            const second = (lane + offset) % laneCounts[difficulty];
            if (second === lane || ends[second] + 0.12 > time) continue;
            notes.push({ time, lane: second });
            ends[second] = time;
            added++;
          }
          if (added) lastChord = time;
        }
      }
      return [difficulty, { version: 2, difficulty, notes }];
    }),
  ) as Record<Difficulty, Chart>;
}
