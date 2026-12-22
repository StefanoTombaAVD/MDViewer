// Prints the next release version as `key=value` lines for GITHUB_OUTPUT.
// Usage: node scripts/next-version.mjs <rc|stable>
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const TAG = /^v(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/;

function compare(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * The configured version is used until it has a stable release; from then on the
 * patch number is increased, unless the configured version is raised further.
 */
export function nextVersion(channel, configured, tags) {
  if (channel !== "rc" && channel !== "stable") {
    throw new Error(`Unknown channel "${channel}": expected rc or stable`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(configured)) {
    throw new Error(`The configured version must be x.y.z, found "${configured}"`);
  }

  const releases = tags.flatMap((tag) => {
    const match = TAG.exec(tag);
    if (!match) return [];
    return [{ base: match.slice(1, 4).map(Number), rc: match[4] ? Number(match[4]) : null }];
  });
  const latestStable = releases
    .filter((release) => release.rc === null)
    .map((release) => release.base)
    .sort(compare)
    .at(-1);

  let target = configured.split(".").map(Number);
  if (latestStable && compare(target, latestStable) <= 0) {
    target = [latestStable[0], latestStable[1], latestStable[2] + 1];
  }
  const base = target.join(".");
  const previousStable = latestStable ? `v${latestStable.join(".")}` : "";
  if (channel === "stable") {
    return { version: base, tag: `v${base}`, msiVersion: base, previousTag: previousStable };
  }

  const lastRc = Math.max(
    0,
    ...releases
      .filter((release) => release.rc !== null && compare(release.base, target) === 0)
      .map((release) => release.rc),
  );
  const version = `${base}-rc.${lastRc + 1}`;
  return {
    version,
    tag: `v${version}`,
    // Windows Installer only accepts numeric versions.
    msiVersion: `${base}.${lastRc + 1}`,
    previousTag: lastRc > 0 ? `v${base}-rc.${lastRc}` : previousStable,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const configPath = new URL("../src-tauri/tauri.conf.json", import.meta.url);
  const { version: configured } = JSON.parse(readFileSync(configPath, "utf8"));
  const tags = execFileSync("git", ["tag", "--list", "v*"], { encoding: "utf8" }).split(/\r?\n/);
  const next = nextVersion(process.argv[2], configured, tags);
  const config = {
    version: next.version,
    bundle: { windows: { wix: { version: next.msiVersion } } },
  };
  console.log(`version=${next.version}`);
  console.log(`tag=${next.tag}`);
  console.log(`previous_tag=${next.previousTag}`);
  console.log(`tauri_config=${JSON.stringify(config)}`);
}
