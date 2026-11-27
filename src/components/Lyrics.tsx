import type { Lyrics } from "../shared/model";
import { lyricPosition } from "../core/lyrics";

export default function LyricsColumn({
  lyrics,
  time,
}: {
  lyrics: Lyrics;
  time: number;
}) {
  const { index, active } = lyricPosition(lyrics.cues, time);
  const anchor = Math.max(0, index);
  return (
    <aside className="lyrics-column" aria-label="Song lyrics">
      <span className="lyrics-label">LYRICS</span>
      <div className="lyric-lines">
        {lyrics.cues
          .slice(Math.max(0, anchor - 3), anchor + 4)
          .map((cue, position) => {
            const i = Math.max(0, anchor - 3) + position;
            return (
              <p
                key={i}
                className={`lyric-line ${active && i === index ? "current" : ""}`}
                aria-current={active && i === index ? "true" : undefined}
                style={{ top: `${50 + (anchor - i) * 16}%` }}
              >
                {cue.text}
              </p>
            );
          })}
      </div>
    </aside>
  );
}
