import type { Note } from "../shared/model";
import { findHit, WINDOWS, type Judgement } from "./judgement";

/** One judgement per note, including holds. Physical inputs own their releases. */
export class RhythmEngine {
  judged = new Map<number, Judgement>();
  holds = new Map<number, Exclude<Judgement, "miss">>();
  inputs = new Map<string, number>();
  combo = 0;
  maxCombo = 0;
  feedback = "FIND YOUR FLOW";
  private cursor = 0;
  private graceUntil = -Infinity;
  constructor(readonly notes: Note[]) {}
  held(lane: number) {
    return [...this.inputs.values()].includes(lane);
  }
  private judge(index: number, judgement: Judgement) {
    this.holds.delete(index);
    this.judged.set(index, judgement);
    this.combo = judgement === "miss" ? 0 : this.combo + 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.feedback = judgement.toUpperCase();
  }
  advance(time: number) {
    const due: { index: number; judgement: Judgement; time: number }[] = [];
    for (const [index, head] of this.holds) {
      const note = this.notes[index],
        end = note.time + note.duration!;
      if (!this.held(note.lane) && time > this.graceUntil)
        due.push({
          index,
          judgement: "miss",
          time: Math.min(time, Math.max(note.time, this.graceUntil)),
        });
      else if (time >= end && this.held(note.lane))
        due.push({ index, judgement: head, time: end });
    }
    while (
      this.cursor < this.notes.length &&
      this.notes[this.cursor].time < time - WINDOWS.good
    ) {
      if (!this.judged.has(this.cursor) && !this.holds.has(this.cursor))
        due.push({
          index: this.cursor,
          judgement: "miss",
          time: this.notes[this.cursor].time + WINDOWS.good,
        });
      this.cursor++;
    }
    // A delayed frame must preserve the order of missed heads and completed tails.
    due.sort((a, b) => a.time - b.time || a.index - b.index);
    for (const event of due) this.judge(event.index, event.judgement);
  }
  press(id: string, lane: number, time: number, paused = false) {
    if (this.inputs.has(id)) return;
    // Expire an abandoned hold even if no render frame ran before this press.
    if (!paused && time > this.graceUntil) this.advance(time);
    // Re-grabbing a paused hold must happen before checking missing inputs.
    this.inputs.set(id, lane);
    if (paused) return;
    this.advance(time);
    if ([...this.holds.keys()].some((i) => this.notes[i].lane === lane)) return;
    const hit = findHit(this.notes, this.judged, lane, time);
    if (!hit) {
      this.feedback = "EARLY / LATE";
      return;
    }
    if (this.notes[hit.index].duration) {
      this.holds.set(hit.index, hit.judgement as "perfect" | "good");
      this.feedback = "HOLD";
    } else this.judge(hit.index, hit.judgement);
  }
  release(id: string, time: number, paused = false) {
    if (!paused) this.advance(time);
    const lane = this.inputs.get(id);
    this.inputs.delete(id);
    if (paused || lane === undefined || this.held(lane)) return;
    for (const [index, head] of this.holds) {
      const note = this.notes[index];
      if (note.lane === lane)
        this.judge(
          index,
          time >= note.time + note.duration! - WINDOWS.good ? head : "miss",
        );
    }
  }
  releasePrefix(prefix: string, time: number, paused = false) {
    for (const id of this.inputs.keys())
      if (id.startsWith(prefix)) this.release(id, time, paused);
  }
  resume(time: number) {
    this.graceUntil = time + 0.25;
  }
}

export function midiAction(
  data: Uint8Array,
  notes: number[],
  channel: "all" | number,
) {
  if (data.length < 3 || (channel !== "all" && (data[0] & 15) + 1 !== channel))
    return null;
  const command = data[0] & 0xf0,
    lane = notes.indexOf(data[1]);
  if (lane < 0 || (command !== 0x90 && command !== 0x80)) return null;
  return {
    lane,
    down: command === 0x90 && data[2] > 0,
    id: `${data[0] & 15}:${data[1]}`,
  };
}
