import { useEffect, useRef, type ReactNode } from "react";
import { projectLaneTexture } from "../core/texture";
import { highway } from "../core/highway";
import {
  difficulties,
  laneCounts,
  type Difficulty,
  type Track,
} from "../shared/model";
export const formatTime = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const keyLabel = (s: string) =>
  s
    .replace(/^Key|^Digit/, "")
    .replace("Space", "␣")
    .replace("Arrow", "");
export function Cover({
  track,
  large = false,
}: {
  track: Track;
  large?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={`cover art-${track.art} ${large ? "large" : ""} ${track.metadata?.albumArt ? "album-cover" : ""}`}
      style={track.metadata?.albumArt ? { backgroundImage: "none" } : undefined}
    >
      {track.metadata?.albumArt ? (
        <img src={track.metadata.albumArt} alt="" />
      ) : (
        <span className="cover-mark">∿</span>
      )}
    </div>
  );
}
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}
export function DifficultyPicker({
  value,
  onChange,
}: {
  value: Difficulty;
  onChange: (d: Difficulty) => void;
}) {
  return (
    <div className="difficulty" aria-label="Difficulty">
      {difficulties.map((d) => (
        <button
          key={d}
          aria-pressed={value === d}
          className={value === d ? "selected" : ""}
          onClick={() => onChange(d)}
        >
          {d[0].toUpperCase() + d.slice(1)}
        </button>
      ))}
    </div>
  );
}
export function LanePreview({
  difficulty,
  keys,
  skin,
  laneLength = 1,
}: {
  difficulty: Difficulty;
  keys: string[];
  skin?: string;
  laneLength?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current!;
    let disposed = false;
    const image = new Image();
    function draw() {
      if (disposed) return;
      const { width: w, height: h } = c.getBoundingClientRect(),
        dpr = devicePixelRatio || 1;
      if (!w || !h) return;
      c.width = Math.floor(w * dpr);
      c.height = Math.floor(h * dpr);
      const g = c.getContext("2d")!,
        road = highway(w, h + 65, laneLength),
        { point, depth, target } = road;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const quad = (
        l: number,
        r: number,
        near: number,
        far: number,
        fill: string,
      ) => {
        const pts = [
          point(l, near),
          point(r, near),
          point(r, far),
          point(l, far),
        ];
        g.fillStyle = fill;
        g.beginPath();
        g.moveTo(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
        g.closePath();
        g.fill();
      };
      quad(0, 5, 0, depth, "#141924");
      if (image.complete && image.naturalWidth) {
        g.globalAlpha = 0.6;
        g.drawImage(
          projectLaneTexture(image, w, h + 65, laneLength, dpr),
          0,
          0,
          w,
          h + 65,
        );
        g.globalAlpha = 1;
      }
      colors.forEach((color, i) => {
        const active = i < laneCounts[difficulty];
        if (!active) quad(i, i + 1, 0, depth, "#05060acc");
        const a = point(i, 0),
          b = point(i, depth);
        g.strokeStyle = "#ffffff22";
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
        g.globalAlpha = active ? 1 : 0.2;
        quad(
          i + 0.15,
          i + 0.85,
          depth * (0.15 + i * 0.13),
          depth * (0.18 + i * 0.13),
          color,
        );
        if (i === 1 || i === 3)
          quad(i + 0.3, i + 0.7, depth * 0.08, depth * 0.42, color + "80");
        g.globalAlpha = 1;
      });
      g.strokeStyle = "#c7ff5e";
      g.beginPath();
      g.moveTo(0, target);
      g.lineTo(w, target);
      g.stroke();
    }
    image.onload = draw;
    if (skin) image.src = skin;
    const observer = new ResizeObserver(draw);
    observer.observe(c);
    draw();
    return () => {
      disposed = true;
      observer.disconnect();
      image.onload = null;
    };
  }, [difficulty, skin, laneLength]);
  return (
    <div className="lane-preview">
      <canvas
        ref={canvas}
        className="mini-highway"
        role="img"
        aria-label={
          "Highway preview, lane length " + Math.round(laneLength * 100) + "%"
        }
      />
      <div className="keycaps">
        {keys.map((k, i) => (
          <kbd className={i >= laneCounts[difficulty] ? "muted" : ""} key={i}>
            {keyLabel(k)}
          </kbd>
        ))}
      </div>
    </div>
  );
}
export const colors = ["#6694ff", "#94f56e", "#bf72fa", "#d4ff65", "#7794ff"];

export function PlayerAvatar({
  name,
  image,
  small = false,
}: {
  name: string;
  image?: string;
  small?: boolean;
}) {
  return (
    <div className={small ? "small-avatar" : "avatar"}>
      {image ? (
        <img src={image} alt={name + "'s profile picture"} />
      ) : (
        <span aria-hidden="true">{name[0]?.toUpperCase() || "?"}</span>
      )}
    </div>
  );
}
