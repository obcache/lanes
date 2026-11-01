import { useEffect, useState } from "react";
import type { Chart, Difficulty, Run, Track } from "../shared/model";
import { hash } from "./storage";
const hashes = new WeakMap<Chart, Promise<string>>();
export function bestForChart(
  runs: Run[],
  trackId: string,
  difficulty: Difficulty,
  chartHash: string,
) {
  const matches = runs.filter(
    (r) =>
      r.trackId === trackId &&
      r.difficulty === difficulty &&
      r.chartHash === chartHash,
  );
  return matches.length ? Math.max(...matches.map((r) => r.score)) : null;
}
export function usePersonalBests(
  tracks: Track[],
  runs: Run[],
  difficulty: Difficulty,
) {
  const [scores, setScores] = useState<Record<string, number | null>>({});
  useEffect(() => {
    let canceled = false;
    const candidates = new Set(
      runs.filter((r) => r.difficulty === difficulty).map((r) => r.trackId),
    );
    void Promise.all(
      tracks
        .filter((t) => candidates.has(t.id))
        .map(async (t) => {
          const chart = t.charts[difficulty];
          if (!hashes.has(chart))
            hashes.set(chart, hash(JSON.stringify(chart)));
          return [
            t.id,
            bestForChart(runs, t.id, difficulty, await hashes.get(chart)!),
          ] as const;
        }),
    )
      .then((entries) => {
        if (!canceled) setScores(Object.fromEntries(entries));
      })
      .catch(() => {
        if (!canceled) setScores({});
      });
    return () => {
      canceled = true;
    };
  }, [tracks, runs, difficulty]);
  return scores;
}
