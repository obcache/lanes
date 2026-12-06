import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  Music2,
  ListMusic,
  Trophy,
  UserRound,
  Settings as SettingsIcon,
  CheckCircle2,
  Minus,
  Square,
  X,
  ChevronRight,
  Pin,
  PinOff,
  PanelLeftOpen,
  CloudDownload,
} from "lucide-react";
import {
  defaults,
  fallbackProfile,
  LibrarySchema,
  PlaylistsSchema,
  ProfileSchema,
  SettingsSchema,
  RunsSchema,
  CatalogStateSchema,
  type CatalogState,
  type Track,
  type Settings,
  type Profile,
  type Playlist,
  type Run,
} from "./shared/model";
import {
  loadState,
  writeStore,
  importMusic,
  getAudio,
  api,
  hash,
  readStore,
  downloadCatalogAudio,
  removeCatalogAudio,
  authStatus,
} from "./core/storage";
import { ApiError, type AuthStatus } from "./shared/auth";
import { demoTracks } from "./core/demo";
import Library from "./components/Library";
import Playlists from "./components/Playlists";
import SettingsPage from "./components/Settings";
import ProfilePage from "./components/Profile";
import Leaderboards from "./components/Leaderboards";
import Game from "./components/Game";
import {
  connectMidi,
  disconnectMidi,
  isMidiPermissionError,
  useMidiError,
} from "./core/midi";
import { MidiAccessNotice } from "./components/MidiAccess";
import { useImageUrl } from "./core/images";
import { PlayerAvatar } from "./components/ui";
import {
  LibraryManagerContext,
  LibraryPlaylistContext,
  LibraryMenu,
  ManagerContextSurface,
} from "./components/LibraryManager";
import ServerLibrary from "./components/ServerLibrary";
import {
  activeCatalog,
  CatalogEntrySchema,
  catalogDownloadRecord,
  catalogServer,
  fetchCatalog,
  reconcileCatalog,
  rememberCatalogDownload,
  type CatalogEntry,
  type CatalogSnapshot,
} from "./core/catalog";
import { managerWebUrl, type ManagerRequest } from "./shared/integration";
type State = {
  settings: Settings;
  tracks: Track[];
  playlists: Playlist[];
  profile: Profile;
  runs: Run[];
};
const nav = [
  ["library", "Library", Music2],
  ["playlists", "Playlists", ListMusic],
  ["leaderboards", "Leaderboards", Trophy],
  ["profile", "Profile", UserRound],
  ["settings", "Settings", SettingsIcon],
] as const;
export default function App() {
  const [state, setState] = useState<State>({
      settings: defaults,
      tracks: [],
      playlists: [],
      profile: fallbackProfile,
      runs: [],
    }),
    [ready, setReady] = useState(false),
    [fatal, setFatal] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(""),
    [selected, setSelected] = useState("demo-glass"),
    [playing, setPlaying] = useState<Track | null>(null),
    [queue, setQueue] = useState<Track[]>([]),
    [saveStatus, setSaveStatus] = useState("Changes saved locally.");
  const [deviceAccessOpen, setDeviceAccessOpen] = useState(false),
    midiError = useMidiError();
  const [navOpen, setNavOpen] = useState(false);
  const [account, setAccount] = useState<AuthStatus>({ connected: false });
  const accountRef = useRef(account);
  accountRef.current = account;
  const runsWrites = useRef<Promise<void>>(Promise.resolve());
  const scoreUploads = useRef(new Map<string, Promise<void>>());
  const sidebar = useRef<HTMLElement>(null);
  const autoHideNav = !!playing && !state.settings.playNavPinned;
  useEffect(() => {
    setNavOpen(false);
    if (!autoHideNav) return;
    const reveal = (event: PointerEvent) => {
      const rect = sidebar.current?.getBoundingClientRect();
      if (event.clientY < 33) return;
      if (
        event.clientX <= 60 ||
        (rect && event.clientX <= rect.right && event.clientY <= rect.bottom)
      )
        setNavOpen(true);
      else if (!sidebar.current?.querySelector(":focus-visible"))
        setNavOpen(false);
    };
    window.addEventListener("pointermove", reveal, { passive: true });
    return () => window.removeEventListener("pointermove", reveal);
  }, [autoHideNav]);
  const stateRef = useRef(state);
  const provenance = useRef<CatalogState>({ schemaVersion: 1, entries: [] });
  const libraryWrites = useRef<Promise<unknown>>(Promise.resolve());
  const playlistWrites = useRef<Promise<void>>(Promise.resolve());
  const [catalog, setCatalog] = useState<CatalogSnapshot | null>(null),
    [catalogError, setCatalogError] = useState(""),
    [catalogLoading, setCatalogLoading] = useState(false),
    [catalogOpen, setCatalogOpen] = useState(false),
    [managerInstalled, setManagerInstalled] = useState<boolean | null>(null),
    [managerOpening, setManagerOpening] = useState(false);
  const catalogRequest = useRef<string | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const themeUrl = useImageUrl(state.profile.theme);
  stateRef.current = state;
  const notify = useCallback((s: string) => setMessage(s), []);
  const refreshAccount = useCallback(async () => {
    const base = stateRef.current.settings.apiUrl;
    const status = await authStatus(base);
    if (stateRef.current.settings.apiUrl === base) {
      accountRef.current = status;
      setAccount(status);
    }
  }, []);
  useEffect(() => {
    if (!ready) return;
    accountRef.current = { connected: false };
    setAccount({ connected: false });
    void refreshAccount().catch(() => {});
    const refresh = () => void refreshAccount().catch(() => {});
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("lanes-auth-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("lanes-auth-changed", refresh);
    };
  }, [ready, state.settings.apiUrl, refreshAccount]);
  useEffect(() => {
    if (!state.settings.midiAccessAllowed) {
      disconnectMidi();
      return;
    }
    if (ready && state.settings.midiEnabled)
      void connectMidi().catch((error) => {
        if (!isMidiPermissionError(error))
          notify(`MIDI connection: ${String(error)}`);
      });
  }, [
    ready,
    state.settings.midiEnabled,
    state.settings.midiAccessAllowed,
    notify,
  ]);
  useEffect(() => {
    void Promise.all([loadState(), readStore<CatalogState>("catalog")])
      .then(([s, downloaded]) => {
        provenance.current = downloaded;
        setState(s);
        setReady(true);
      })
      .catch((e) =>
        setFatal(
          `Local data could not be opened: ${String(e)}. Existing files have been preserved.`,
        ),
      );
  }, []);
  const mutateLibrary = useCallback(
    (
      operation: (
        tracks: Track[],
        catalog: CatalogState,
      ) =>
        | Promise<{ tracks: Track[]; catalog: CatalogState }>
        | { tracks: Track[]; catalog: CatalogState },
    ) => {
      const next = libraryWrites.current
        .catch(() => {})
        .then(async () => {
          const result = await operation(
            stateRef.current.tracks,
            provenance.current,
          );
          CatalogStateSchema.parse(result.catalog);
          const removed = stateRef.current.tracks.filter(
            (t) =>
              !result.tracks.some((next) => next.id === t.id) &&
              result.catalog.entries.some((e) => e.id === t.id && e.owned),
          );
          const libraryChanged = result.tracks !== stateRef.current.tracks;
          if (libraryChanged)
            await writeStore("library", {
              schemaVersion: 1,
              tracks: result.tracks,
            });
          // Failure after the song write leaves an independent local copy rather than granting deletion ownership.
          if (libraryChanged) {
            stateRef.current = { ...stateRef.current, tracks: result.tracks };
            setState((s) => ({ ...s, tracks: result.tracks }));
          }
          if (
            JSON.stringify(result.catalog) !==
            JSON.stringify(provenance.current)
          )
            await writeStore("catalog", result.catalog);
          provenance.current = result.catalog;
          for (const track of removed)
            await removeCatalogAudio(track.id).catch(() => {});
        });
      libraryWrites.current = next;
      return next;
    },
    [],
  );
  const refreshCatalog = useCallback(async () => {
    const url = stateRef.current.settings.apiUrl;
    if (!url || catalogRequest.current === url) return;
    catalogRequest.current = url;
    setCatalogLoading(true);
    try {
      const snapshot = await fetchCatalog(url);
      if (stateRef.current.settings.apiUrl !== url) return;
      await mutateLibrary(async (tracks, stored) => {
        if (stateRef.current.settings.apiUrl !== url)
          return { tracks, catalog: stored };
        const result = await reconcileCatalog(url, snapshot, tracks, stored);
        return { tracks: result.tracks, catalog: result.provenance };
      });
      if (stateRef.current.settings.apiUrl === url) {
        setCatalog(snapshot);
        setCatalogError("");
      }
    } catch (e) {
      if (stateRef.current.settings.apiUrl === url) {
        setCatalog(null);
        setCatalogError(String(e));
      }
    } finally {
      if (catalogRequest.current === url) {
        catalogRequest.current = null;
        setCatalogLoading(false);
      }
    }
  }, [mutateLibrary]);
  useEffect(() => {
    setCatalog(null);
    setCatalogError("");
    if (!ready || !state.settings.apiUrl) return;
    void refreshCatalog();
    const refresh = () => {
      if (!document.hidden && !playingRef.current) void refreshCatalog();
    };
    const timer = setInterval(refresh, 5 * 60 * 1000);
    window.addEventListener("focus", refresh);
    window.addEventListener("lanes-auth-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("lanes-auth-changed", refresh);
    };
  }, [ready, state.settings.apiUrl, refreshCatalog]);
  useEffect(() => {
    const detect = () => {
      void window.lanes
        ?.managerStatus()
        .then((s) => setManagerInstalled(s.installed))
        .catch(() => setManagerInstalled(false));
    };
    detect();
    window.addEventListener("focus", detect);
    return () => window.removeEventListener("focus", detect);
  }, []);
  async function openManager(request: ManagerRequest) {
    if (managerOpening) return;
    if (!window.lanes) {
      openManagerWeb(request);
      return;
    }
    setManagerOpening(true);
    try {
      await libraryWrites.current.catch(() => {});
      const s = stateRef.current;
      await Promise.all([
        writeStore("settings", s.settings),
        writeStore("library", { schemaVersion: 1, tracks: s.tracks }),
        writeStore("playlists", { schemaVersion: 1, playlists: s.playlists }),
        writeStore("profile", s.profile),
        writeStore("runs", { schemaVersion: 1, runs: s.runs }),
      ]);
      const result = await window.lanes.managerOpen(request);
      if (result.launched) {
        setManagerInstalled(true);
        notify(
          "Library manager opened. Export its JSON edits, then import them in LANES Settings to apply them.",
        );
      }
    } catch (e) {
      notify(String(e));
    } finally {
      setManagerOpening(false);
    }
  }
  function openManagerWeb(request: ManagerRequest) {
    try {
      if (window.lanes)
        void window.lanes.managerWeb(request).catch((e) => notify(String(e)));
      else
        window.open(
          managerWebUrl(stateRef.current.settings.apiUrl, request),
          "_blank",
          "noopener,noreferrer",
        );
    } catch (e) {
      notify(String(e));
    }
  }
  async function syncCatalog(
    entries: CatalogEntry[],
    progress: (s: string) => void,
  ) {
    const url = stateRef.current.settings.apiUrl;
    const fresh = await fetchCatalog(url);
    setCatalog(fresh);
    const localIds = new Set(stateRef.current.tracks.map((t) => t.id));
    if (
      localIds.size + entries.filter((e) => !localIds.has(e.track.id)).length >
      2000
    )
      throw Error(
        "Your local library has a 2,000-song limit. Select fewer songs or use Library Manager to review your collection first.",
      );
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i],
        id = entry.track.id;
      const current = fresh.entries.find((e) => e.track.id === id);
      if (
        !current ||
        current.deleted ||
        !current.hasAudio ||
        current.revision !== entry.revision
      )
        throw Error(
          "The server library changed. Review the refreshed list and try again.",
        );
      progress(`Syncing ${i + 1} of ${entries.length}: ${entry.track.title}`);
      if (!id.startsWith("demo-")) {
        let haveAudio = false;
        try {
          haveAudio = (await hash(await getAudio(id))) === id;
        } catch {
          /* Download unavailable local media. */
        }
        if (!haveAudio) await downloadCatalogAudio(url, id);
      }
      const check = await api(url, `/catalog/${id}`);
      if (check.schemaVersion !== 1)
        throw Error("Unsupported catalog response.");
      const latest = CatalogEntrySchema.parse(check.entry);
      if (
        stateRef.current.settings.apiUrl !== url ||
        !latest ||
        latest.track.id !== id ||
        latest.deleted ||
        !latest.hasAudio ||
        latest.revision !== entry.revision
      )
        throw Error(
          "The catalog changed during download. Refresh and try again.",
        );
      await mutateLibrary(async (tracks, stored) => {
        const local = tracks.find((t) => t.id === id);
        const track = {
          ...entry.track,
          favorite: local?.favorite ?? false,
          importedAt: local?.importedAt ?? new Date().toISOString(),
        };
        const old = stored.entries.find(
          (e) => e.server === catalogServer(url) && e.id === id,
        );
        const record = await catalogDownloadRecord(
          url,
          entry,
          track,
          !local || old?.owned === true,
        );
        const updated = local
          ? tracks.map((t) => (t.id === id ? track : t))
          : [...tracks, track];
        return {
          tracks: updated,
          catalog: rememberCatalogDownload(stored, record, !!local),
        };
      });
    }
    await refreshCatalog();
  }
  function showCatalog() {
    if (playingRef.current) {
      notify("Return to Library to sync server songs.");
      return;
    }
    setCatalogOpen(true);
    void refreshCatalog();
  }
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 6500);
    return () => clearTimeout(t);
  }, [message]);
  const save = useCallback(
    (name: Parameters<typeof writeStore>[0], value: unknown) => {
      setSaveStatus("Saving locally…");
      return writeStore(name, value)
        .then(() => setSaveStatus("Changes saved locally."))
        .catch((e) => {
          setSaveStatus("Could not save local changes.");
          notify(`Could not save: ${String(e)}`);
        });
    },
    [notify],
  );
  const changeSettings = useCallback(
    (settings: Settings) => {
      setState((s) => ({ ...s, settings }));
      return save("settings", settings);
    },
    [save],
  );
  function openMidiAccess() {
    setPlaying(null);
    setDeviceAccessOpen(true);
    void changeSettings({ ...stateRef.current.settings, lastPage: "settings" });
  }
  async function retryMidi() {
    try {
      await connectMidi();
      await changeSettings({ ...stateRef.current.settings, midiEnabled: true });
      notify("MIDI access granted. Choose your controller in Settings.");
    } catch (error) {
      if (!isMidiPermissionError(error)) notify(String(error));
    }
  }
  const changeProfile = useCallback(
    (patch: Partial<Profile>) => {
      const profile = { ...stateRef.current.profile, ...patch };
      stateRef.current = { ...stateRef.current, profile };
      setState((s) => ({ ...s, profile }));
      save("profile", profile);
    },
    [save],
  );
  const persistPlaylists = useCallback((playlists: Playlist[]) => {
    const valid = PlaylistsSchema.parse({ schemaVersion: 1, playlists });
    stateRef.current = { ...stateRef.current, playlists: valid.playlists };
    setState((s) => ({ ...s, playlists }));
    const next = playlistWrites.current
      .catch(() => {})
      .then(() => writeStore("playlists", valid));
    playlistWrites.current = next;
    return next;
  }, []);
  const changePlaylists = (playlists: Playlist[]) => {
    void persistPlaylists(playlists).catch((e) =>
      notify(`Could not save playlists: ${String(e)}`),
    );
  };
  async function addToPlaylist(track: string, playlist: string) {
    const current = stateRef.current.playlists.find((p) => p.id === playlist);
    if (!current || !stateRef.current.tracks.some((t) => t.id === track))
      throw Error("Song or playlist no longer exists.");
    if (current.trackIds.includes(track)) return;
    await persistPlaylists(
      stateRef.current.playlists.map((p) =>
        p.id === playlist ? { ...p, trackIds: [...p.trackIds, track] } : p,
      ),
    );
    notify(`Added to ${current.name}.`);
  }
  async function createPlaylistWithTrack(name: string, track: string) {
    if (!name.trim() || !stateRef.current.tracks.some((t) => t.id === track))
      throw Error("Enter a playlist name and choose an existing song.");
    await persistPlaylists([
      ...stateRef.current.playlists,
      { id: crypto.randomUUID(), name: name.trim(), trackIds: [track] },
    ]);
    notify(`Created ${name.trim()} and added the song.`);
  }
  const persistRuns = useCallback((runs: Run[]) => {
    const checked = RunsSchema.parse({ schemaVersion: 1, runs }).runs;
    stateRef.current = { ...stateRef.current, runs: checked };
    setState((s) => ({ ...s, runs: checked }));
    const task = runsWrites.current
      .catch(() => {})
      .then(() => writeStore("runs", { schemaVersion: 1, runs: checked }));
    runsWrites.current = task;
    return task;
  }, []);
  const uploadScore = useCallback(
    async (run: Run) => {
      const s = stateRef.current,
        t = s.tracks.find((t) => t.id === run.trackId);
      if (!t)
        throw new ApiError(409, "Track no longer exists. Result kept locally.");
      const account = await authStatus(s.settings.apiUrl);
      if (!account.connected || !account.user)
        throw new ApiError(401, "Sign in to sync this score.");
      if (
        run.online &&
        (run.online.userId !== account.user.id ||
          run.online.server !== catalogServer(s.settings.apiUrl))
      )
        throw new ApiError(
          409,
          "This result belongs to another account or server.",
        );
      const serializedChart = JSON.stringify(t.charts[run.difficulty]);
      const chartHash = await hash(serializedChart);
      if (chartHash !== run.chartHash)
        throw new ApiError(
          409,
          "This result used an earlier local map. Its score remains in local history.",
        );
      await api(s.settings.apiUrl, "/charts", "POST", {
        trackId: t.id,
        title: t.title,
        artist: t.artist.trim() || "Unknown artist",
        duration: t.duration,
        chartHash,
        chart: t.charts[run.difficulty],
        serializedChart,
      });
      await api(s.settings.apiUrl, "/runs", "POST", {
        ...run,
        expectedUserId: account.user.id,
      });
      const current = stateRef.current.runs.find((r) => r.id === run.id);
      if (current)
        await persistRuns(
          stateRef.current.runs.map((r) =>
            r.id === run.id
              ? {
                  ...r,
                  online: {
                    server: catalogServer(s.settings.apiUrl),
                    userId: account.user!.id,
                    state: "synced",
                  },
                }
              : r,
          ),
        );
    },
    [persistRuns],
  );
  const sync = useCallback(
    (run: Run) => {
      const existing = scoreUploads.current.get(run.id);
      if (existing) return existing;
      const saved = stateRef.current.runs.find((r) => r.id === run.id) ?? run;
      const task = uploadScore(saved).finally(() =>
        scoreUploads.current.delete(run.id),
      );
      scoreUploads.current.set(run.id, task);
      return task;
    },
    [uploadScore],
  );
  const drainScores = useCallback(async () => {
    const auth = accountRef.current,
      base = catalogServer(stateRef.current.settings.apiUrl);
    if (!auth.connected || !auth.user) return;
    const pending = stateRef.current.runs.filter(
      (r) =>
        r.online?.state === "pending" &&
        r.online.server === base &&
        r.online.userId === auth.user!.id,
    );
    for (const run of pending) {
      if (
        accountRef.current.user?.id !== auth.user.id ||
        catalogServer(stateRef.current.settings.apiUrl) !== base
      )
        break;
      try {
        await sync(run);
      } catch (error) {
        if (
          error instanceof ApiError &&
          [400, 403, 404, 409, 422].includes(error.status)
        ) {
          await persistRuns(
            stateRef.current.runs.map((r) =>
              r.id === run.id && r.online
                ? {
                    ...r,
                    online: {
                      ...r.online,
                      state: "blocked",
                      message: error.message.slice(0, 500),
                    },
                  }
                : r,
            ),
          );
          continue;
        }
        break; // Offline or expired session: keep pending for a later retry.
      }
    }
  }, [sync, persistRuns]);
  useEffect(() => {
    if (!ready || !account.connected) return;
    void drainScores().catch(() => {});
    const timer = setInterval(() => void drainScores().catch(() => {}), 30000);
    return () => clearInterval(timer);
  }, [ready, account.connected, account.user?.id, drainScores]);
  const complete = useCallback(
    async (run: Run) => {
      const auth = accountRef.current,
        base = catalogServer(stateRef.current.settings.apiUrl);
      const saved: Run = {
        ...run,
        ...(base && auth.user && (auth.connected || auth.remembered)
          ? {
              online: {
                server: base,
                userId: auth.user.id,
                state: "pending" as const,
              },
            }
          : {}),
      };
      await persistRuns([...stateRef.current.runs, saved].slice(-2000));
      await drainScores();
    },
    [persistRuns, drainScores],
  );
  async function imports(files: FileList) {
    if (busy) return;
    for (const file of Array.from(files)) {
      try {
        const track = await importMusic(file, setBusy);
        let duplicate = false;
        await mutateLibrary((tracks, stored) => {
          duplicate = tracks.some((t) => t.id === track.id);
          return {
            tracks: duplicate ? tracks : [...tracks, track],
            catalog: {
              ...stored,
              entries: stored.entries.map((e) =>
                e.id === track.id ? { ...e, owned: false } : e,
              ),
            },
          };
        });
        if (duplicate) {
          notify(
            `${track.title} is already in your library. Its copy is now kept as a personal import.`,
          );
          continue;
        }
        setSelected(track.id);
        notify(`${track.title} imported. Four difficulty maps are ready.`);
      } catch (e) {
        notify(String(e));
      }
    }
    setBusy("");
  }
  async function exportData() {
    try {
      await Promise.all(
        [libraryWrites.current, playlistWrites.current, runsWrites.current].map(
          (task) => task.catch(() => {}),
        ),
      );
      const s = stateRef.current,
        data = JSON.stringify(
          {
            schemaVersion: 1,
            settings: s.settings,
            library: { schemaVersion: 1, tracks: s.tracks },
            playlists: { schemaVersion: 1, playlists: s.playlists },
            profile: s.profile,
            runs: { schemaVersion: 1, runs: s.runs },
            catalog: provenance.current,
          },
          null,
          2,
        );
      if (window.lanes) await window.lanes.exportData(data);
      else {
        const a = document.createElement("a"),
          url = URL.createObjectURL(
            new Blob([data], { type: "application/json" }),
          );
        a.href = url;
        a.download = "lanes-backup-v1.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      notify("JSON export prepared. Audio stays in local storage.");
    } catch (e) {
      notify(String(e));
    }
  }
  async function upgradeMaps(track: Track) {
    if (busy) return;
    try {
      setBusy("Analyzing attacks, accents and sustained notes…");
      const analyzed = track.id.startsWith("demo-")
        ? demoTracks.find((t) => t.id === track.id)!
        : await importMusic(
            new File([await getAudio(track.id)], `${track.title}.audio`),
            setBusy,
          );
      await mutateLibrary((tracks, stored) => ({
        tracks: tracks.map((t) =>
          t.id === track.id
            ? { ...t, bpm: analyzed.bpm, charts: analyzed.charts }
            : t,
        ),
        catalog: stored,
      }));
      notify(
        "Four maps regenerated with rhythm, chords and holds. Previous scores remain in session history.",
      );
    } catch (e) {
      notify(String(e));
    } finally {
      setBusy("");
    }
  }
  async function importData() {
    try {
      let text: string | null = null;
      if (window.lanes) text = await window.lanes.importData();
      else {
        text = await new Promise<string | null>((resolve) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".json";
          input.onchange = () => {
            const f = input.files?.[0];
            if (!f) return resolve(null);
            if (f.size > 30 * 1024 * 1024) {
              notify("Choose JSON smaller than 30 MB.");
              resolve(null);
              return;
            }
            void f.text().then(resolve);
          };
          input.oncancel = () => resolve(null);
          input.click();
        });
      }
      if (!text) return;
      const raw = JSON.parse(text);
      if (raw.schemaVersion !== 1) throw Error("Unsupported backup version.");
      const settings = SettingsSchema.parse(raw.settings),
        library = LibrarySchema.parse(raw.library),
        playlists = PlaylistsSchema.parse(raw.playlists),
        profile = ProfileSchema.parse(raw.profile),
        runs = RunsSchema.parse(raw.runs);
      const downloaded = CatalogStateSchema.parse(
        raw.catalog ?? { schemaVersion: 1, entries: [] },
      );
      if (
        window.lanes &&
        raw.library.tracks.some((t: Track) => !t.id.startsWith("demo-"))
      )
        notify(
          "Imported metadata references local media. Keep the media folder or reimport missing audio.",
        );
      const priorPlaylistWrites = playlistWrites.current,
        priorRunsWrites = runsWrites.current;
      const operation = libraryWrites.current
        .catch(() => {})
        .then(async () => {
          await Promise.all(
            [priorPlaylistWrites, priorRunsWrites].map((task) =>
              task.catch(() => {}),
            ),
          );
          provenance.current = downloaded;
          const imported = {
            settings,
            tracks: library.tracks,
            playlists: playlists.playlists,
            profile,
            runs: runs.runs,
          };
          stateRef.current = imported;
          setState(imported);
          await Promise.all([
            writeStore("settings", settings),
            writeStore("library", library),
            writeStore("playlists", playlists),
            writeStore("profile", profile),
            writeStore("runs", runs),
            writeStore("catalog", downloaded),
          ]);
        });
      libraryWrites.current = operation;
      playlistWrites.current = operation;
      runsWrites.current = operation;
      await operation;
      notify("Local JSON backup imported.");
    } catch (e) {
      notify(`Import failed: ${String(e)}`);
    }
  }
  const page = state.settings.lastPage;
  const publishedTracks = useMemo(
    () => activeCatalog(catalog).map((e) => e.track),
    [catalog],
  );
  const missingCount = useMemo(() => {
    const local = new Set(state.tracks.map((t) => t.id));
    return publishedTracks.filter((t) => !local.has(t.id)).length;
  }, [publishedTracks, state.tracks]);
  if (fatal)
    return (
      <div className="startup-error" role="alert">
        <h1>We couldn't open your workspace.</h1>
        <p>{fatal}</p>
      </div>
    );
  if (!ready)
    return (
      <div className="loading-screen">
        <img src="./icon.svg" width="64" />
        <p>Opening your library…</p>
      </div>
    );
  return (
    <LibraryManagerContext.Provider
      value={{
        open: openManager,
        web: openManagerWeb,
        installed: managerInstalled,
        opening: managerOpening,
      }}
    >
      <LibraryPlaylistContext.Provider
        value={{
          playlists: state.playlists,
          add: addToPlaylist,
          create: createPlaylistWithTrack,
        }}
      >
        <ManagerContextSurface>
          <div
            className={`app ${state.profile.background ? "has-background" : ""} ${state.profile.theme ? "has-theme" : ""}`}
            style={
              {
                ...(state.profile.background
                  ? {
                      backgroundImage: `linear-gradient(#0c0d1280,#0c0d12b0),url("${state.profile.background}")`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : {}),
                ...(themeUrl && state.profile.theme
                  ? { "--theme-image": `url("${themeUrl}")` }
                  : {}),
              } as CSSProperties
            }
          >
            <div className="titlebar">
              <span>
                LANES{" "}
                <small> / {playing ? "NOW PLAYING" : page.toUpperCase()}</small>
              </span>
              <LibraryMenu
                unreadCount={missingCount}
                request={{
                  page: page === "playlists" ? "playlists" : "library",
                  track: state.tracks.some((t) => t.id === selected)
                    ? selected
                    : undefined,
                }}
                onCatalog={showCatalog}
              />
              {window.lanes ? (
                <div className="window-controls">
                  <button
                    aria-label="Minimize"
                    onClick={() => window.lanes?.window("minimize")}
                  >
                    <Minus size={15} />
                  </button>
                  <button
                    aria-label="Maximize"
                    onClick={() => window.lanes?.window("maximize")}
                  >
                    <Square size={12} />
                  </button>
                  <button
                    aria-label="Close"
                    onClick={() => window.lanes?.window("close")}
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <span className="preview-label">Browser preview</span>
              )}
            </div>
            <div
              className={`app-body ${playing ? "play-mode" : ""} ${autoHideNav ? "nav-auto-hide" : ""} ${navOpen ? "nav-open" : ""}`}
            >
              {autoHideNav && !navOpen ? (
                <button
                  className="nav-reveal"
                  aria-label="Show navigation"
                  aria-controls="main-navigation"
                  aria-expanded={false}
                  onClick={() => {
                    setNavOpen(true);
                    requestAnimationFrame(() =>
                      sidebar.current
                        ?.querySelector<HTMLButtonElement>(".nav-pin")
                        ?.focus(),
                    );
                  }}
                >
                  <PanelLeftOpen size={20} />
                </button>
              ) : null}
              <aside
                id="main-navigation"
                ref={sidebar}
                className="sidebar"
                inert={autoHideNav && !navOpen}
                onFocusCapture={() => setNavOpen(true)}
                onBlurCapture={(event) => {
                  if (
                    !event.currentTarget.contains(event.relatedTarget) &&
                    !event.currentTarget.matches(":hover")
                  )
                    setNavOpen(false);
                }}
              >
                {playing ? (
                  <button
                    className="nav-pin"
                    aria-label={
                      state.settings.playNavPinned
                        ? "Unpin navigation"
                        : "Pin navigation"
                    }
                    aria-pressed={state.settings.playNavPinned}
                    onClick={() => {
                      setNavOpen(false);
                      void changeSettings({
                        ...stateRef.current.settings,
                        playNavPinned: !stateRef.current.settings.playNavPinned,
                      });
                    }}
                  >
                    {state.settings.playNavPinned ? (
                      <PinOff size={17} />
                    ) : (
                      <Pin size={17} />
                    )}
                    <span>
                      {state.settings.playNavPinned
                        ? "Auto-hide"
                        : "Pin navigation"}
                    </span>
                  </button>
                ) : null}
                <button
                  className="brand"
                  aria-label="LANES library"
                  onClick={() => {
                    setPlaying(null);
                    changeSettings({ ...state.settings, lastPage: "library" });
                  }}
                >
                  <img src="./icon.svg" alt="" />
                  <span>
                    lanes<span className="brand-dot">.</span>
                  </span>
                </button>
                <nav>
                  {nav.map(([id, label, Icon]) => (
                    <button
                      key={id}
                      aria-label={label}
                      className={page === id && !playing ? "active" : ""}
                      onClick={() => {
                        setPlaying(null);
                        setQueue([]);
                        changeSettings({ ...state.settings, lastPage: id });
                      }}
                    >
                      <Icon size={20} />
                      <span>{label}</span>
                      {page === id && !playing ? (
                        <span className="nav-dot" />
                      ) : null}
                    </button>
                  ))}
                </nav>
                <div className="sidebar-bottom">
                  {catalog?.role === "player" && missingCount > 0 ? (
                    <button
                      className="server-song-notice"
                      onClick={showCatalog}
                    >
                      <CloudDownload size={17} />
                      <span>
                        {missingCount} server{" "}
                        {missingCount === 1 ? "song" : "songs"} available
                      </span>
                    </button>
                  ) : null}
                  <div className="local-tag">
                    <span />{" "}
                    {state.settings.apiUrl
                      ? "Server configured"
                      : "Local workspace"}
                  </div>
                  <button
                    className="player-profile"
                    onClick={() => {
                      setPlaying(null);
                      setQueue([]);
                      changeSettings({
                        ...state.settings,
                        lastPage: "profile",
                      });
                    }}
                  >
                    <PlayerAvatar
                      name={state.profile.displayName}
                      image={state.profile.avatar}
                      small
                    />
                    <span>
                      <strong>{state.profile.displayName}</strong>
                      <small>{state.runs.length} sessions played</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                </div>
              </aside>
              <div
                className={`workspace ${playing ? "is-playing" : page === "library" ? "is-library" : ""}`}
              >
                <MidiAccessNotice
                  error={midiError}
                  onOpen={openMidiAccess}
                  onRetry={retryMidi}
                />
                {playing ? (
                  <>
                    <Game
                      runs={state.runs}
                      key={playing.id}
                      track={playing}
                      settings={state.settings}
                      profile={state.profile}
                      onExit={() => setPlaying(null)}
                      onComplete={complete}
                      onSync={sync}
                      nextTitle={queue[0]?.title}
                      onNext={
                        queue.length
                          ? () => {
                              setPlaying(queue[0]);
                              setQueue(queue.slice(1));
                            }
                          : undefined
                      }
                    />
                  </>
                ) : page === "library" ? (
                  <Library
                    tracks={state.tracks}
                    settings={state.settings}
                    profile={state.profile}
                    runs={state.runs}
                    onUpdate={async (id, patch) => {
                      await mutateLibrary((tracks, stored) => ({
                        tracks: tracks.map((t) =>
                          t.id === id ? { ...t, ...patch } : t,
                        ),
                        catalog: stored,
                      }));
                      notify("Song metadata saved locally.");
                    }}
                    onImport={imports}
                    onUpgrade={upgradeMaps}
                    busy={busy}
                    selected={selected}
                    setSelected={setSelected}
                    onFavorite={(id) => {
                      void mutateLibrary((tracks, stored) => ({
                        tracks: tracks.map((t) =>
                          t.id === id ? { ...t, favorite: !t.favorite } : t,
                        ),
                        catalog: stored,
                      })).catch((e) => notify(String(e)));
                    }}
                    onDifficulty={(difficulty) =>
                      changeSettings({ ...state.settings, difficulty })
                    }
                    onSort={(librarySort, librarySortDirection) =>
                      changeSettings({
                        ...stateRef.current.settings,
                        librarySort,
                        librarySortDirection,
                      })
                    }
                    onPlay={(t) => {
                      setQueue([]);
                      setPlaying(t);
                    }}
                  />
                ) : page === "playlists" ? (
                  <Playlists
                    difficulty={state.settings.difficulty}
                    onDifficulty={(difficulty) =>
                      changeSettings({
                        ...stateRef.current.settings,
                        difficulty,
                      })
                    }
                    playlists={state.playlists}
                    tracks={state.tracks}
                    onChange={changePlaylists}
                    onPlay={(tracks) => {
                      setQueue(tracks.slice(1));
                      setPlaying(tracks[0]);
                    }}
                  />
                ) : page === "settings" ? (
                  <SettingsPage
                    settings={state.settings}
                    onChange={changeSettings}
                    notify={notify}
                    onExport={exportData}
                    onImport={importData}
                    deviceAccessOpen={deviceAccessOpen}
                    onOpenDeviceAccess={() => setDeviceAccessOpen(true)}
                  />
                ) : page === "profile" ? (
                  <ProfilePage
                    auth={account}
                    onRefreshAuth={refreshAccount}
                    profile={state.profile}
                    settings={state.settings}
                    runs={state.runs}
                    onChange={changeProfile}
                    notify={notify}
                  />
                ) : (
                  <Leaderboards
                    settings={state.settings}
                    tracks={publishedTracks}
                    catalogError={catalogError}
                    onRefresh={refreshCatalog}
                  />
                )}
              </div>
            </div>
            <footer className="statusbar">
              <span>
                <CheckCircle2 size={13} /> Local library
              </span>
              <i />
              <span>{saveStatus}</span>
              <span className="status-right">5 lanes. Infinite rhythm.</span>
            </footer>
            {message ? (
              <div role="status" className="toast">
                <CheckCircle2 size={18} />
                <span>{message}</span>
                <button
                  aria-label="Dismiss notification"
                  onClick={() => setMessage("")}
                >
                  <X size={15} />
                </button>
              </div>
            ) : null}
            {catalogOpen ? (
              <ServerLibrary
                snapshot={catalog}
                tracks={state.tracks}
                error={
                  catalogError ||
                  (!state.settings.apiUrl
                    ? "Connect a server in Settings and sign in from Profile first."
                    : "")
                }
                loading={catalogLoading}
                onRefresh={refreshCatalog}
                onSync={syncCatalog}
                onClose={() => setCatalogOpen(false)}
              />
            ) : null}
          </div>
        </ManagerContextSurface>
      </LibraryPlaylistContext.Provider>
    </LibraryManagerContext.Provider>
  );
}
