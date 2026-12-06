import { z } from "zod";
export const difficulties = ["beginner", "normal", "expert", "pro"] as const;
export type Difficulty = (typeof difficulties)[number];
export const laneCounts: Record<Difficulty, number> = {
  beginner: 3,
  normal: 4,
  expert: 5,
  pro: 5,
};
export const NoteSchema = z.object({
  time: z.number().min(0).max(3600),
  lane: z.number().int().min(0).max(4),
  duration: z.number().min(0.15).max(10).optional(),
});
export type Note = z.infer<typeof NoteSchema>;
export const ChartSchema = z
  .object({
    version: z.union([z.literal(1), z.literal(2)]),
    difficulty: z.enum(difficulties),
    notes: z.array(NoteSchema).max(50000),
  })
  .refine((c) => {
    const ends = [-1, -1, -1, -1, -1];
    return c.notes.every(
      (n, i) =>
        n.lane < laneCounts[c.difficulty] &&
        (i === 0 || n.time >= c.notes[i - 1].time) &&
        (c.version === 2 || n.duration === undefined) &&
        n.time > ends[n.lane] &&
        ((ends[n.lane] = n.time + (n.duration || 0)), true),
    );
  }, "Invalid lane or unsorted notes");
export type Chart = z.infer<typeof ChartSchema>;
export const MetadataSchema = z.object({
  album: z.string().max(200).default(""),
  trackNumber: z
    .string()
    .max(20)
    .regex(/^(?:\d{1,4}(?:\/\d{1,4})?)?$/)
    .default(""),
  year: z.number().int().min(1000).max(9999).nullable().default(null),
  duration: z.number().positive().max(86400).nullable().default(null),
  sampleRate: z
    .number()
    .int()
    .positive()
    .max(2_000_000)
    .nullable()
    .default(null),
  bitrate: z.number().positive().max(100_000_000).nullable().default(null),
  albumArt: z.string().max(1_000_000).default(""),
});
export type TrackMetadata = z.infer<typeof MetadataSchema>;
export const LyricsSchema = z
  .object({
    version: z.literal(1),
    format: z.enum(["lrc", "srt"]),
    fileName: z.string().min(1).max(200),
    cues: z
      .array(
        z.object({
          start: z.number().min(0).max(86400),
          end: z.number().positive().max(86400).nullable(),
          text: z.string().min(1).max(1000),
        }),
      )
      .min(1)
      .max(5000),
  })
  .refine(
    (lyrics) =>
      lyrics.cues.every(
        (cue, i) =>
          (cue.end === null || cue.end > cue.start) &&
          (i === 0 || cue.start >= lyrics.cues[i - 1].start),
      ) && lyrics.cues.reduce((n, cue) => n + cue.text.length, 0) <= 1_000_000,
    "Invalid lyric timing or text size",
  );
export type Lyrics = z.infer<typeof LyricsSchema>;
export const TrackSchema = z
  .object({
    id: z.string().regex(/^(demo-[a-z]+|[a-f0-9]{64})$/),
    title: z.string().min(1).max(200),
    artist: z.string().max(200),
    metadata: MetadataSchema.default(() => MetadataSchema.parse({})),
    lyrics: LyricsSchema.nullable().optional(),
    duration: z.number().positive().max(1800),
    bpm: z.number().min(0).max(300),
    favorite: z.boolean(),
    art: z.number().int().min(0).max(2),
    importedAt: z.string(),
    charts: z.object({
      beginner: ChartSchema,
      normal: ChartSchema,
      expert: ChartSchema,
      pro: ChartSchema,
    }),
  })
  .refine(
    (track) =>
      difficulties.every(
        (d) =>
          track.charts[d].difficulty === d &&
          track.charts[d].notes.every(
            (n) => n.time + (n.duration || 0) <= track.duration,
          ),
      ),
    "Chart difficulty or duration mismatch",
  );
export type Track = z.infer<typeof TrackSchema>;
export const SettingsSchema = z.object({
  schemaVersion: z.literal(1),
  offsetMs: z.number().min(-250).max(250),
  volume: z.number().min(0).max(1),
  scrollSpeed: z.number().min(1).max(6),
  laneLength: z.number().min(0.6).max(3).default(1),
  playNavPinned: z.boolean().default(true),
  librarySort: z
    .enum([
      "title",
      "artist",
      "album",
      "year",
      "trackNumber",
      "duration",
      "bpm",
      "sampleRate",
      "bitrate",
      "score",
      "favorite",
    ])
    .default("title"),
  librarySortDirection: z.enum(["asc", "desc"]).default("asc"),
  keybinds: z
    .array(
      z
        .string()
        .regex(
          /^(Key[A-Z]|Digit[0-9]|Space|Arrow(Left|Right|Up|Down)|Semicolon|Quote|Comma|Period|Slash|BracketLeft|BracketRight)$/,
        ),
    )
    .length(5)
    .refine((v) => new Set(v).size === 5, "Use a unique key for each lane"),
  midiNotes: z
    .array(z.number().int().min(0).max(127))
    .length(5)
    .refine(
      (v) => new Set(v).size === 5,
      "Use a unique MIDI note for each lane",
    ),
  midiChannel: z.union([z.literal("all"), z.number().int().min(1).max(16)]),
  midiDevice: z.string().max(200),
  midiEnabled: z.boolean().default(false),
  midiAccessAllowed: z.boolean().default(true),
  apiUrl: z.union([
    z.literal(""),
    z.url().refine((v) => {
      const u = new URL(v);
      return (
        u.protocol === "https:" ||
        (u.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(u.hostname))
      );
    }, "Use HTTPS or local HTTP"),
  ]),
  lastPage: z.enum([
    "library",
    "playlists",
    "leaderboards",
    "profile",
    "settings",
  ]),
  difficulty: z.enum(difficulties),
});
export type Settings = z.infer<typeof SettingsSchema>;
export const defaults: Settings = {
  schemaVersion: 1,
  offsetMs: 0,
  volume: 0.65,
  scrollSpeed: 3,
  laneLength: 1,
  playNavPinned: true,
  librarySort: "title",
  librarySortDirection: "asc",
  keybinds: ["KeyD", "KeyF", "KeyJ", "KeyK", "KeyL"],
  midiNotes: [60, 62, 64, 65, 67],
  midiChannel: "all",
  midiDevice: "all",
  midiEnabled: false,
  midiAccessAllowed: true,
  apiUrl: "",
  lastPage: "library",
  difficulty: "expert",
};
export const LibrarySchema = z.object({
  schemaVersion: z.literal(1),
  tracks: z.array(TrackSchema).max(2000),
});
// Download ownership is separate from song documents exchanged with the manager.
export const CatalogStateSchema = z.object({
  schemaVersion: z.literal(1),
  entries: z
    .array(
      z.object({
        server: z.string().max(2000),
        id: TrackSchema.shape.id,
        revision: z.number().int().positive(),
        fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
        owned: z.boolean(),
      }),
    )
    .max(10000),
});
export type CatalogState = z.infer<typeof CatalogStateSchema>;
export const PlaylistsSchema = z.object({
  schemaVersion: z.literal(1),
  playlists: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string().min(1).max(80),
        trackIds: z.array(z.string().max(80)).max(2000),
      }),
    )
    .max(200),
});
export type Playlist = z.infer<typeof PlaylistsSchema>["playlists"][number];
export const ProfileSchema = z.object({
  schemaVersion: z.literal(1),
  displayName: z.string().min(1).max(60),
  background: z.string().max(8_000_000),
  laneSkin: z.string().max(8_000_000),
  theme: z.string().max(8_000_000).default(""),
  avatar: z.string().max(8_000_000).default(""),
});
export type Profile = z.infer<typeof ProfileSchema>;
export const RunSchema = z.object({
  id: z.uuid(),
  trackId: z.string().max(80),
  chartHash: z.string().regex(/^[a-f0-9]{64}$/),
  difficulty: z.enum(difficulties),
  total: z.number().int().positive().max(50000),
  perfect: z.number().int().min(0),
  good: z.number().int().min(0),
  miss: z.number().int().min(0),
  maxCombo: z.number().int().min(0),
  score: z.number().int().min(0),
  accuracy: z.number().min(0).max(100),
  completedAt: z.iso.datetime(),
  online: z
    .object({
      server: z.string().url().max(2000),
      userId: z.string().min(1).max(80),
      state: z.enum(["pending", "synced", "blocked"]),
      message: z.string().max(500).optional(),
    })
    .optional(),
});
export type Run = z.infer<typeof RunSchema>;
export const RunsSchema = z.object({
  schemaVersion: z.literal(1),
  runs: z.array(RunSchema).max(2000),
});
export const schemas = {
  settings: SettingsSchema,
  library: LibrarySchema,
  playlists: PlaylistsSchema,
  profile: ProfileSchema,
  runs: RunsSchema,
  catalog: CatalogStateSchema,
};
export type StoreName = keyof typeof schemas;
export const fallbackProfile: Profile = {
  schemaVersion: 1,
  displayName: "Local player",
  background: "",
  laneSkin: "",
  theme: "",
  avatar: "",
};
export interface DesktopBridge {
  authStatus: () => Promise<import("./auth").AuthStatus>;
  read: (name: StoreName) => Promise<unknown>;
  write: (name: StoreName, value: unknown) => Promise<void>;
  importAudio: (id: string, bytes: ArrayBuffer) => Promise<void>;
  audioUrl: (id: string) => Promise<string>;
  api: (path: string, method: string, body?: unknown) => Promise<unknown>;
  window: (action: "minimize" | "maximize" | "close") => void;
  exportData: (value: string) => Promise<void>;
  importData: () => Promise<string | null>;
  managerStatus: () => Promise<{ installed: boolean }>;
  managerOpen: (
    request: import("./integration").ManagerRequest,
  ) => Promise<{ launched: boolean }>;
  managerWeb: (
    request: import("./integration").ManagerRequest,
  ) => Promise<void>;
  catalogAudio: (id: string) => Promise<void>;
  removeCatalogAudio: (id: string) => Promise<void>;
}
