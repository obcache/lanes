import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Pause, Play, RotateCcw, UploadCloud } from "lucide-react";
import {
  laneCounts,
  type Track,
  type Settings,
  type Profile,
  type Run,
} from "../shared/model";
import { summarize } from "../core/judgement";
import { RhythmEngine, midiAction } from "../core/rhythm-engine";
import { highway } from "../core/highway";
import { projectLaneTexture } from "../core/texture";
import { getAudio, hash } from "../core/storage";
import { synthesize } from "../core/demo";
import { onMidi, onMidiDisconnect } from "../core/midi";
import { Cover, colors, formatTime, keyLabel } from "./ui";
import LyricsColumn from "./Lyrics";
import { lyricPosition } from "../core/lyrics";
type Engine = {
  ctx: AudioContext;
  buffer: AudioBuffer;
  source: AudioBufferSourceNode | null;
  gain: GainNode;
  start: number;
  position: number;
  paused: boolean;
  finished: boolean;
  rhythm: RhythmEngine;
  flash: number[];
  virtual: number;
};
export default function Game({
  track,
  settings,
  profile,
  onExit,
  onComplete,
  onSync,
  nextTitle,
  onNext,
  runs,
}: {
  track: Track;
  settings: Settings;
  profile: Profile;
  onExit: () => void;
  onComplete: (run: Run) => Promise<void>;
  onSync: (run: Run) => Promise<void>;
  nextTitle?: string;
  onNext?: () => void;
  runs: Run[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    engine = useRef<Engine | null>(null),
    [state, setState] = useState({
      loading: true,
      paused: false,
      error: "",
      time: 0,
      score: 0,
      combo: 0,
      accuracy: 100,
    }),
    [result, setResult] = useState<Run | null>(null),
    [sync, setSync] = useState(""),
    [retry, setRetry] = useState(0);
  const chart = track.charts[settings.difficulty],
    count = laneCounts[settings.difficulty];
  useEffect(() => {
    let canceled = false,
      raf = 0,
      lastHud = 0,
      finishing = false;
    setState({
      loading: true,
      paused: false,
      error: "",
      time: 0,
      score: 0,
      combo: 0,
      accuracy: 100,
    });
    setResult(null);
    setSync("");
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const current = (e: Engine) =>
      e.paused ? e.position : ctx.currentTime - e.start + e.virtual;
    function play(e: Engine) {
      const source = ctx.createBufferSource();
      source.buffer = e.buffer;
      source.connect(e.gain);
      e.start = ctx.currentTime - e.position;
      e.virtual = 0;
      source.start(
        ctx.currentTime + Math.max(0, -e.position),
        Math.max(0, Math.min(e.position, e.buffer.duration - 0.001)),
      );
      e.source = source;
      e.paused = false;
    }
    function pause() {
      const e = engine.current;
      if (!e || e.finished) return;
      if (e.paused) {
        void ctx.resume().then(() => {
          if (canceled) return;
          play(e);
          e.rhythm.resume(current(e) - settings.offsetMs / 1000);
          setState((s) => ({ ...s, paused: false }));
        });
      } else {
        e.position = current(e);
        e.source?.stop();
        e.paused = true;
        setState((s) => ({ ...s, paused: true }));
      }
    }
    function hit(id: string, lane: number) {
      const e = engine.current;
      if (!e || e.finished || lane < 0 || lane >= count) return;
      e.flash[lane] = ctx.currentTime;
      e.rhythm.press(id, lane, current(e) - settings.offsetMs / 1000, e.paused);
    }
    function release(id: string) {
      const e = engine.current;
      if (e && !e.finished)
        e.rhythm.release(id, current(e) - settings.offsetMs / 1000, e.paused);
    }
    const key = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Escape") {
        event.preventDefault();
        pause();
        return;
      }
      const lane = settings.keybinds.indexOf(event.code);
      if (lane >= 0) {
        event.preventDefault();
        hit(`key:${event.code}`, lane);
      }
    };
    const keyUp = (event: KeyboardEvent) => release(`key:${event.code}`);
    const removeMidi = onMidi((data, device) => {
      if (settings.midiDevice !== "all" && device !== settings.midiDevice)
        return;
      const action = midiAction(data, settings.midiNotes, settings.midiChannel);
      if (action) {
        const id = `midi:${device}:${action.id}`;
        if (action.down) hit(id, action.lane);
        else release(id);
      }
      if ((data[0] & 0xf0) === 0xb0 && [120, 123].includes(data[1])) {
        const e = engine.current;
        e?.rhythm.releasePrefix(
          `midi:${device}:${data[0] & 15}:`,
          current(e) - settings.offsetMs / 1000,
          e.paused,
        );
      }
    });
    const removeDisconnect = onMidiDisconnect((device) => {
      const e = engine.current;
      if (e)
        e.rhythm.releasePrefix(
          `midi:${device}:`,
          current(e) - settings.offsetMs / 1000,
          e.paused,
        );
    });
    const touch = (ev: PointerEvent) => {
      const rect = canvas.current!.getBoundingClientRect();
      canvas.current!.setPointerCapture(ev.pointerId);
      hit(
        `pointer:${ev.pointerId}`,
        highway(rect.width, rect.height, settings.laneLength).laneAt(
          ev.clientX - rect.left,
          ev.clientY - rect.top,
        ),
      );
    };
    const touchEnd = (ev: PointerEvent) => release(`pointer:${ev.pointerId}`);
    const blur = () => {
      const e = engine.current;
      if (!e || e.finished) return;
      if (!e.paused) pause();
      e.rhythm.inputs.clear();
    };
    async function finish(e: Engine) {
      if (finishing) return;
      finishing = true;
      e.finished = true;
      e.source?.stop();
      const totals = summarize(
        e.rhythm.judged,
        chart.notes.length,
        e.rhythm.maxCombo,
      );
      const run: Run = {
        ...totals,
        id: crypto.randomUUID(),
        trackId: track.id,
        difficulty: settings.difficulty,
        chartHash: await hash(JSON.stringify(chart)),
        completedAt: new Date().toISOString(),
      };
      setResult(run);
      try {
        await onComplete(run);
      } catch (error) {
        setSync(`Could not save result: ${String(error)}`);
      }
    }
    const laneImage = new Image();
    if (profile.laneSkin) laneImage.src = profile.laneSkin;
    let texture: HTMLCanvasElement | null = null,
      textureKey = "";
    function draw() {
      if (canceled) return;
      const e = engine.current,
        c = canvas.current;
      if (!e || !c) return;
      const rect = c.getBoundingClientRect(),
        dpr = devicePixelRatio || 1;
      if (
        c.width !== Math.floor(rect.width * dpr) ||
        c.height !== Math.floor(rect.height * dpr)
      ) {
        c.width = Math.floor(rect.width * dpr);
        c.height = Math.floor(rect.height * dpr);
      }
      const g = c.getContext("2d")!,
        w = rect.width,
        h = rect.height;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const time = current(e),
        judgementTime = time - settings.offsetMs / 1000,
        road = highway(w, h, settings.laneLength),
        speed = 85 + settings.scrollSpeed * 60,
        { target, depth, point } = road,
        rhythm = e.rhythm;
      if (!e.paused && !e.finished) rhythm.advance(judgementTime);
      function quad(
        left: number,
        right: number,
        near: number,
        far: number,
        fill: string,
      ) {
        const a = point(left, near),
          b = point(right, near),
          c = point(right, far),
          d = point(left, far);
        g.fillStyle = fill;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.lineTo(c.x, c.y);
        g.lineTo(d.x, d.y);
        g.closePath();
        g.fill();
      }
      quad(0, 5, 0, depth, "#0e1019e8");
      if (laneImage.complete && laneImage.naturalWidth) {
        const key = [w, h, dpr, settings.laneLength].join(":");
        if (textureKey !== key) {
          texture = projectLaneTexture(
            laneImage,
            w,
            h,
            settings.laneLength,
            dpr,
          );
          textureKey = key;
        }
        g.save();
        g.globalAlpha = 0.45;
        g.drawImage(texture!, 0, 0, w, h);
        g.restore();
      }
      for (let i = 0; i < 5; i++) {
        quad(
          i + 0.025,
          i + 0.975,
          0,
          depth,
          i >= count
            ? "#05060acc"
            : rhythm.held(i)
              ? colors[i] + "35"
              : "#ffffff04",
        );
        const near = point(i, 0),
          far = point(i, depth);
        g.strokeStyle = "#ffffff24";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(near.x, near.y);
        g.lineTo(far.x, far.y);
        g.stroke();
        g.fillStyle = i < count ? colors[i] : "#404252";
        g.font = "600 17px system-ui";
        g.textAlign = "center";
        g.fillText(keyLabel(settings.keybinds[i]), ((i + 0.5) * w) / 5, h - 28);
      }
      // Clip note bodies at the horizon and judgement line.
      g.save();
      const farLeft = point(0, depth),
        farRight = point(5, depth);
      g.beginPath();
      g.moveTo(0, target + 24);
      g.lineTo(w, target + 24);
      g.lineTo(farRight.x, farRight.y);
      g.lineTo(farLeft.x, farLeft.y);
      g.closePath();
      g.clip();
      for (let i = 0; i < chart.notes.length; i++) {
        const n = chart.notes[i];
        if (rhythm.judged.has(i)) continue;
        const active = rhythm.holds.has(i),
          distance = (n.time - time) * speed,
          head = active ? 0 : distance,
          tail = (n.time + (n.duration || 0) - time) * speed;
        if (head > depth) break;
        if (tail < -30) continue;
        if (n.duration) {
          quad(
            n.lane + 0.22,
            n.lane + 0.78,
            head,
            Math.min(depth, tail),
            colors[n.lane] + (active ? "ba" : "65"),
          );
          if (tail <= depth)
            quad(
              n.lane + 0.13,
              n.lane + 0.87,
              tail - 4,
              tail + 4,
              colors[n.lane],
            );
        }
        quad(n.lane + 0.1, n.lane + 0.9, head - 6, head + 6, colors[n.lane]);
      }
      g.restore();
      g.strokeStyle = "#c7ff5e";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, target);
      g.lineTo(w, target);
      g.stroke();
      g.textAlign = "center";
      g.font = "700 18px system-ui";
      g.fillStyle = "#c7ff5e";
      g.fillText(
        time < 0 ? `READY ${Math.ceil(-time)}` : e.rhythm.feedback,
        w / 2,
        h * 0.25,
      );
      if (e.paused) {
        g.fillStyle = "#080a12bc";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "white";
        g.font = "600 32px system-ui";
        g.fillText("Paused", w / 2, h / 2);
      }
      if (
        time >= track.duration + Math.max(0, settings.offsetMs / 1000) + 0.11 &&
        !e.finished
      )
        void finish(e);
      if (performance.now() - lastHud > 80) {
        const s = summarize(
          e.rhythm.judged,
          Math.max(1, e.rhythm.judged.size),
          e.rhythm.maxCombo,
        );
        setState((v) => ({
          ...v,
          time,
          score: s.score,
          combo: e.rhythm.combo,
          accuracy: s.accuracy,
        }));
        lastHud = performance.now();
      }
      raf = requestAnimationFrame(draw);
    }
    window.render_game_to_text = () => {
      const e = engine.current;
      return JSON.stringify({
        mode: e?.finished ? "result" : e?.paused ? "paused" : "playing",
        coordinateSystem:
          "five lanes left-to-right 0–4; time in seconds; notes descend to bottom judgement line",
        time: e ? current(e) : 0,
        activeLanes: count,
        combo: e?.rhythm.combo || 0,
        score: e
          ? summarize(e.rhythm.judged, chart.notes.length, e.rhythm.maxCombo)
              .score
          : 0,
        holds: e ? [...e.rhythm.holds.keys()] : [],
        judgements: e ? Object.fromEntries(e.rhythm.judged) : {},
        heldLanes: e ? [...e.rhythm.inputs.values()] : [],
        laneLength: settings.laneLength,
        lyrics: track.lyrics
          ? (() => {
              const position = lyricPosition(
                track.lyrics.cues,
                e ? current(e) : -2,
              );
              return {
                ...position,
                text: position.active
                  ? track.lyrics.cues[position.index].text
                  : "",
              };
            })()
          : null,
        notes: chart.notes
          .filter(
            (n, i) =>
              e &&
              !e.rhythm.judged.has(i) &&
              n.time > current(e) - 0.15 &&
              n.time < current(e) + 2,
          )
          .slice(0, 20),
      });
    };
    if (import.meta.env.DEV)
      window.advanceTime = (ms: number) => {
        const e = engine.current;
        if (e && !e.paused && !e.finished) e.virtual += ms / 1000;
      };
    void (async () => {
      try {
        await ctx.resume();
        const buffer = track.id.startsWith("demo-")
          ? synthesize(track, ctx)
          : await ctx.decodeAudioData(await getAudio(track.id));
        if (canceled) return;
        const gain = ctx.createGain();
        gain.gain.value = settings.volume;
        gain.connect(ctx.destination);
        const e: Engine = {
          ctx,
          buffer,
          source: null,
          gain,
          start: 0,
          position: -2,
          paused: false,
          finished: false,
          rhythm: new RhythmEngine(chart.notes),
          flash: [-1, -1, -1, -1, -1],
          virtual: 0,
        };
        engine.current = e;
        play(e);
        setState((s) => ({ ...s, loading: false }));
        window.addEventListener("keydown", key);
        window.addEventListener("keyup", keyUp);
        window.addEventListener("blur", blur);
        canvas.current?.addEventListener("pointerdown", touch);
        canvas.current?.addEventListener("pointerup", touchEnd);
        canvas.current?.addEventListener("pointercancel", touchEnd);
        canvas.current?.addEventListener("lostpointercapture", touchEnd);
        raf = requestAnimationFrame(draw);
      } catch (error) {
        setState((s) => ({ ...s, loading: false, error: String(error) }));
      }
    })();
    const visibility = () => {
      if (document.hidden) blur();
    };
    document.addEventListener("visibilitychange", visibility);
    const toggle = () => pause();
    window.addEventListener("lanes:pause", toggle);
    return () => {
      canceled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
      window.removeEventListener("lanes:pause", toggle);
      document.removeEventListener("visibilitychange", visibility);
      canvas.current?.removeEventListener("pointerdown", touch);
      canvas.current?.removeEventListener("pointerup", touchEnd);
      canvas.current?.removeEventListener("pointercancel", touchEnd);
      canvas.current?.removeEventListener("lostpointercapture", touchEnd);
      removeMidi();
      removeDisconnect();
      void ctx.close();
      engine.current = null;
      delete window.advanceTime;
      delete window.render_game_to_text;
    };
  }, [
    track,
    settings.difficulty,
    settings.offsetMs,
    settings.volume,
    settings.scrollSpeed,
    settings.laneLength,
    settings.keybinds,
    settings.midiDevice,
    settings.midiNotes,
    settings.midiChannel,
    profile.laneSkin,
    retry,
  ]);
  return (
    <section
      className={`game-view ${track.lyrics && !result && !state.error ? "has-lyrics" : ""}`}
    >
      <aside className="game-panel" aria-label="Gameplay controls and stats">
        <button className="text-button" onClick={onExit}>
          <ArrowLeft size={18} /> Library
        </button>
        <div className="game-track-identity">
          <Cover track={track} />
          <div>
            <strong>{track.title}</strong>
            <span>
              {settings.difficulty} · {count} lanes
            </span>
          </div>
        </div>
        <button
          className="secondary"
          onClick={() => window.dispatchEvent(new Event("lanes:pause"))}
        >
          {state.paused ? <Play size={17} /> : <Pause size={17} />}{" "}
          {state.paused ? "Resume" : "Pause"}
        </button>
        <div className="game-stats">
          <div>
            <span>SCORE</span>
            <b>{state.score.toLocaleString()}</b>
          </div>
          <div>
            <span>COMBO</span>
            <b>{state.combo}×</b>
          </div>
          <div>
            <span>ACCURACY</span>
            <b>{state.accuracy}%</b>
          </div>
        </div>
        <div className="game-progress">
          <span>{formatTime(Math.max(0, state.time))}</span>
          <progress
            aria-label="Song progress"
            value={Math.max(0, state.time)}
            max={track.duration}
          />
          <span>{formatTime(track.duration)}</span>
        </div>
        <p className="game-help">
          Hit at the lime line. Hold long notes until the tail. Esc to pause.
        </p>
        {nextTitle && onNext ? (
          <button className="secondary next-track" onClick={onNext}>
            Next track: {nextTitle}
          </button>
        ) : null}
      </aside>
      {state.error ? (
        <div role="alert" className="empty-state">
          {state.error}
          <button onClick={onExit}>Back to library</button>
        </div>
      ) : result ? (
        <div className="results">
          <span className="result-symbol">∿</span>
          <h1>Track complete.</h1>
          <p>
            {track.title} · {settings.difficulty}
          </p>
          <div className="result-score">{result.score.toLocaleString()}</div>
          <div className="result-stats">
            <div>
              <b>{result.accuracy}%</b>
              <span>Accuracy</span>
            </div>
            <div>
              <b>{result.maxCombo}×</b>
              <span>Best combo</span>
            </div>
            <div>
              <b>{result.perfect}</b>
              <span>Perfect</span>
            </div>
            <div>
              <b>{result.good}</b>
              <span>Good</span>
            </div>
            <div>
              <b>{result.miss}</b>
              <span>Miss</span>
            </div>
          </div>
          <div className="button-row">
            <button className="primary" onClick={() => setRetry((n) => n + 1)}>
              <RotateCcw size={17} /> Play again
            </button>
            <button className="secondary" onClick={onExit}>
              Back to library
            </button>
            <button
              className="secondary"
              disabled={sync === "Uploading…"}
              onClick={async () => {
                setSync("Uploading…");
                try {
                  await onSync(result);
                  setSync("Score synced to community leaderboard.");
                } catch (e) {
                  setSync(String(e));
                }
              }}
            >
              <UploadCloud size={17} /> Sync score
            </button>
          </div>
          <p role="status">
            {sync ||
              (runs.find((r) => r.id === result.id)?.online?.state === "synced"
                ? "Score synced automatically to the community leaderboard."
                : runs.find((r) => r.id === result.id)?.online?.state ===
                    "pending"
                  ? "Result saved locally. Score will sync automatically when your account is online."
                  : runs.find((r) => r.id === result.id)?.online?.state ===
                      "blocked"
                    ? `Result saved locally. ${runs.find((r) => r.id === result.id)?.online?.message}`
                    : "Result saved locally. Online scores are community submissions.")}
          </p>
        </div>
      ) : (
        <>
          {track.lyrics ? (
            <LyricsColumn lyrics={track.lyrics} time={state.time} />
          ) : null}
          <div className="highway-container">
            <canvas
              ref={canvas}
              aria-label="Five-lane rhythm highway. Use configured keys, MIDI notes, or touch. Hold long notes until their tails reach the lime line."
            />
            {state.loading ? (
              <div className="loading">Preparing audio…</div>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
