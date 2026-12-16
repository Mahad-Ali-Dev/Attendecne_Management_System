import { getCurrentProfile } from "@/lib/data";
import { listDesktopBuilds } from "@/lib/desktopBuilds";
import { formatDate, formatFileSize } from "@/lib/format";
import type { BuildPlatform, DesktopBuild } from "@/lib/types";
import { Download, Monitor } from "lucide-react";

export const dynamic = "force-dynamic";

const PLATFORMS: { value: BuildPlatform; label: string }[] = [
  { value: "windows", label: "Windows" },
  { value: "mac", label: "macOS" },
];

export default async function DownloadsPage() {
  await getCurrentProfile();
  const builds = await listDesktopBuilds();
  // Builds come newest-first, so the first match per OS is the current one.
  const latestFor = (platform: BuildPlatform) => builds.find((b) => b.platform === platform) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Tracker</h1>
        <p className="mt-1 text-sm text-slate-500">
          Get the tracker app that records your Productivity data. Choose the download for your operating system.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {PLATFORMS.map((p) => (
          <PlatformCard key={p.value} label={p.label} build={latestFor(p.value)} />
        ))}
      </div>
    </div>
  );
}

function PlatformCard({ label, build }: { label: string; build: DesktopBuild | null }) {
  return (
    <div className="card p-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <Monitor className="h-7 w-7" />
      </div>
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>

      {build ? (
        <>
          <h2 className="mt-1 text-lg font-semibold text-navy">{build.filename}</h2>
          <p className="mt-1 text-sm text-slate-400">
            {formatFileSize(build.size)} · uploaded {formatDate(build.uploadedAt)}
          </p>
          <a href={build.url} download={build.filename} className="btn-primary mx-auto mt-5 inline-flex w-fit">
            <Download className="h-4 w-4" /> Download for {label}
          </a>
          <p className="mx-auto mt-4 max-w-sm text-xs text-slate-400">
            Extract the zip file and run the app inside. If you already have it installed, this replaces it with the
            latest version.
          </p>
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-400">No {label} build has been uploaded yet — check back soon.</p>
      )}
    </div>
  );
}
