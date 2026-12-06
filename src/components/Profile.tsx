import { useRef, useState } from "react";
import {
  Upload,
  LogIn,
  CloudUpload,
  LogOut,
  Image,
  PanelsTopLeft,
} from "lucide-react";
import type { Profile as ProfileType, Settings, Run } from "../shared/model";
import { ProfileSchema } from "../shared/model";
import { api } from "../core/storage";
import { readImage } from "../core/images";
import { Heading, LanePreview, PlayerAvatar } from "./ui";
import type { AuthStatus } from "../shared/auth";
export default function Profile({
  profile,
  settings,
  runs,
  onChange,
  notify,
  auth,
  onRefreshAuth,
}: {
  profile: ProfileType;
  settings: Settings;
  runs: Run[];
  onChange: (p: Partial<ProfileType>) => void;
  notify: (s: string) => void;
  auth: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}) {
  const [name, setName] = useState(profile.displayName),
    [busy, setBusy] = useState(false),
    backgroundInput = useRef<HTMLInputElement>(null),
    laneInput = useRef<HTMLInputElement>(null),
    themeInput = useRef<HTMLInputElement>(null),
    avatarInput = useRef<HTMLInputElement>(null);
  async function upload(
    file: File | undefined,
    kind: "background" | "laneSkin" | "theme" | "avatar",
  ) {
    if (!file) return;
    try {
      const data = await readImage(file, kind === "avatar");
      onChange({ [kind]: data });
      notify(
        "Appearance saved locally. Sync your profile to upload it to the server.",
      );
    } catch (e) {
      notify(String(e));
    }
  }
  async function load() {
    const data = await api(settings.apiUrl, "/profile");
    window.dispatchEvent(new Event("lanes-auth-changed"));
    if (data.profile) {
      const p = ProfileSchema.parse({ ...data.profile, schemaVersion: 1 });
      onChange(p);
      setName(p.displayName);
    }
    notify("Online profile loaded.");
  }
  return (
    <main className="full-page profile-page">
      <Heading
        title="Your profile"
        description="A little more you. In every session."
        action={
          <button
            className="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                if (auth.connected) {
                  await load();
                } else if (auth.remembered) {
                  await onRefreshAuth();
                } else if (window.lanes) {
                  await api(settings.apiUrl, "/auth/login", "POST");
                  await load();
                } else {
                  if (!settings.apiUrl)
                    throw Error("Connect a server in Settings first.");
                  location.assign(`${settings.apiUrl}/auth/start?remember=1`);
                }
              } catch (e) {
                notify(String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <LogIn size={17} />{" "}
            {busy
              ? "Connecting…"
              : auth.connected
                ? "Account connected"
                : auth.remembered && auth.user
                  ? `Continue as ${auth.user.displayName}`
                  : "Sign in with SSO"}
          </button>
        }
      />
      <section className="profile-identity">
        <PlayerAvatar name={profile.displayName} image={profile.avatar} />
        <div>
          <h2>{profile.displayName}</h2>
          <p>
            {auth.connected
              ? `Connected as ${auth.user?.displayName || "organization account"}`
              : "Playing locally · connect to sync your profile"}
          </p>
        </div>
        <div className="profile-picture-actions">
          <button
            className="secondary"
            onClick={() => avatarInput.current?.click()}
          >
            <Upload size={15} /> Upload picture
          </button>
          {profile.avatar ? (
            <button
              className="text-button"
              onClick={() => onChange({ avatar: "" })}
            >
              Remove picture
            </button>
          ) : null}
          <input
            hidden
            ref={avatarInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Upload profile picture"
            onChange={(e) => {
              void upload(e.target.files?.[0], "avatar");
              e.target.value = "";
            }}
          />
        </div>
      </section>
      {auth.message ? (
        <p className="account-status" role="status">
          {auth.message}
        </p>
      ) : null}
      <form
        className="settings-section inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          onChange({ displayName: name.trim() || "Local player" });
          notify("Display name saved.");
        }}
      >
        <label>
          Display name
          <input
            aria-label="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
          />
        </label>
        <button className="secondary">Save name</button>
      </form>
      <section className="settings-section">
        <div className="section-heading">
          <div>
            <h2>Your stage, your style.</h2>
            <p>
              Customize the full application background, lane texture, and
              library theme separately.
            </p>
          </div>
        </div>
        <div className="appearance-grid">
          <div className="appearance-item">
            <div
              className={`background-preview ${profile.background ? "custom" : ""}`}
              style={
                profile.background
                  ? { backgroundImage: `url("${profile.background}")` }
                  : undefined
              }
            >
              <Image size={28} />
            </div>
            <div className="section-heading">
              <div>
                <h3>Application background</h3>
                <small>PNG, JPEG, WebP · up to 5 MB</small>
              </div>
              <button
                className="secondary"
                onClick={() => backgroundInput.current?.click()}
              >
                <Upload size={15} /> Upload
              </button>
            </div>
            {profile.background ? (
              <button
                className="text-button"
                onClick={() => onChange({ background: "" })}
              >
                Use default
              </button>
            ) : null}
            <input
              hidden
              aria-label="Upload background"
              type="file"
              ref={backgroundInput}
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                void upload(e.target.files?.[0], "background");
                e.target.value = "";
              }}
            />
          </div>
          <div className="appearance-item">
            <div className="skin-preview">
              <LanePreview
                difficulty={settings.difficulty}
                keys={settings.keybinds}
                skin={profile.laneSkin}
                laneLength={settings.laneLength}
              />
            </div>
            <div className="section-heading">
              <div>
                <h3>
                  <PanelsTopLeft size={15} /> Lane texture
                </h3>
                <small>For the full five-lane highway</small>
              </div>
              <button
                className="secondary"
                onClick={() => laneInput.current?.click()}
              >
                <Upload size={15} /> Upload
              </button>
            </div>
            {profile.laneSkin ? (
              <button
                className="text-button"
                onClick={() => onChange({ laneSkin: "" })}
              >
                Use default
              </button>
            ) : null}
            <input
              hidden
              aria-label="Upload lane texture"
              type="file"
              ref={laneInput}
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                void upload(e.target.files?.[0], "laneSkin");
                e.target.value = "";
              }}
            />
          </div>
          <div className="appearance-item">
            <div className="background-preview theme-preview">
              <strong>Your theme.</strong>
            </div>
            <div className="section-heading">
              <div>
                <h3>Theme artwork</h3>
                <small>Banner and covers without album art</small>
              </div>
              <button
                className="secondary"
                onClick={() => themeInput.current?.click()}
              >
                <Upload size={15} /> Upload
              </button>
            </div>
            {profile.theme ? (
              <button
                className="text-button"
                onClick={() => onChange({ theme: "" })}
              >
                Use default
              </button>
            ) : null}
            <input
              hidden
              aria-label="Upload theme"
              type="file"
              ref={themeInput}
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                void upload(e.target.files?.[0], "theme");
                e.target.value = "";
              }}
            />
          </div>
        </div>
      </section>
      <section className="settings-section">
        <h2>Your sessions</h2>
        <div className="profile-stats">
          <div>
            <b>{runs.length}</b>
            <span>Tracks completed</span>
          </div>
          <div>
            <b>{Math.max(0, ...runs.map((r) => r.maxCombo))}×</b>
            <span>Best combo</span>
          </div>
          <div>
            <b>
              {runs.length
                ? (
                    runs.reduce((a, r) => a + r.accuracy, 0) / runs.length
                  ).toFixed(1)
                : "—"}
              %
            </b>
            <span>Average accuracy</span>
          </div>
        </div>
      </section>
      <section className="settings-section">
        <h2>Keep your look in sync.</h2>
        <p>
          Your server profile holds your display name and uploaded artwork. Your
          music library and device settings stay local.
        </p>
        <div className="button-row">
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api(settings.apiUrl, "/profile", "PUT", profile);
                notify("Profile and artwork uploaded.");
              } catch (e) {
                notify(String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <CloudUpload size={17} /> Sync profile
          </button>
          <button
            className="secondary"
            onClick={() => void load().catch((e) => notify(String(e)))}
          >
            Load online profile
          </button>
          <button
            className="text-button"
            onClick={async () => {
              try {
                await api(settings.apiUrl, "/auth/logout", "POST");
                await onRefreshAuth();
                window.dispatchEvent(new Event("lanes-auth-changed"));
                notify("Signed out.");
              } catch (e) {
                notify(String(e));
              }
            }}
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
