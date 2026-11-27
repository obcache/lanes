import { z } from "zod";

export const ManagerRequestSchema = z.object({
  page: z.enum([
    "library",
    "playlists",
    "lyrics",
    "maps",
    "server",
    "settings",
  ]),
  track: z
    .string()
    .regex(/^(demo-[a-z]+|[a-f0-9]{64})$/)
    .optional(),
});
export type ManagerRequest = z.infer<typeof ManagerRequestSchema>;
export const ManagerReleaseSchema = z
  .object({
    schemaVersion: z.literal(1),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    fileName: z
      .string()
      .regex(/^LANES-Library-Manager-\d+\.\d+\.\d+-Setup\.exe$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    size: z
      .number()
      .int()
      .positive()
      .max(250 * 1024 * 1024),
  })
  .refine(
    (r) => r.fileName === `LANES-Library-Manager-${r.version}-Setup.exe`,
    "Release filename does not match version.",
  );
export function serviceUrl(
  apiUrl: string,
  surface: "manager" | "manager-api" | "downloads/library-manager/",
) {
  if (!apiUrl)
    throw Error(
      "Connect a server in Settings to use Library Manager online or download its installer.",
    );
  const url = new URL(apiUrl);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/\/api\/?$/.test(url.pathname) ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname))
    )
  )
    throw Error("Set an HTTPS server URL ending in /api in Settings.");
  url.pathname = url.pathname.replace(
    /api\/?$/,
    surface === "manager" ? "manager/" : surface,
  );
  return url.href;
}
export function managerWebUrl(apiUrl: string, request: ManagerRequest) {
  const valid = ManagerRequestSchema.parse(request);
  const url = new URL(serviceUrl(apiUrl, "manager"));
  url.searchParams.set("page", valid.page);
  if (valid.track) url.searchParams.set("track", valid.track);
  return url.href;
}
