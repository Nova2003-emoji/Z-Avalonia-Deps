#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith("--")) continue;
    args[key.slice(2)] = argv[i + 1];
    i += 1;
  }
  return args;
}

async function sha256File(filePath) {
  const hash = createHash("sha256");
  hash.update(await readFile(filePath));
  return hash.digest("hex");
}

function zipDir(sourceDir, outZip) {
  execFileSync("zip", ["-r", "-9", "-q", outZip, "."], {
    cwd: sourceDir,
    stdio: "inherit",
  });
}

async function findCachedWinNodeExe(cacheDir, nodeVersion) {
  if (!existsSync(cacheDir)) return undefined;
  const stack = [cacheDir];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (
        entry.isFile() &&
        entry.name.toLowerCase() === "node.exe" &&
        full.includes(nodeVersion.replace(/^v/, ""))
      ) {
        return full;
      }
    }
  }
  return undefined;
}

async function downloadVerifiedWinNodeExe(nodeVersion, destFile) {
  const ver = nodeVersion.startsWith("v") ? nodeVersion : `v${nodeVersion}`;
  const baseUrl = `https://nodejs.org/dist/${ver}`;
  const sumsRes = await fetch(`${baseUrl}/SHASUMS256.txt`);
  if (!sumsRes.ok) {
    throw new Error(`Failed to fetch ${baseUrl}/SHASUMS256.txt: HTTP ${sumsRes.status}`);
  }
  const sumsText = await sumsRes.text();
  const match = sumsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.endsWith("  win-x64/node.exe"));
  if (!match) {
    throw new Error(`win-x64/node.exe not listed in ${baseUrl}/SHASUMS256.txt`);
  }
  const expectedSha = match.split(/\s+/)[0].toLowerCase();

  const binRes = await fetch(`${baseUrl}/win-x64/node.exe`);
  if (!binRes.ok) {
    throw new Error(`Failed to download ${baseUrl}/win-x64/node.exe: HTTP ${binRes.status}`);
  }
  const buf = Buffer.from(await binRes.arrayBuffer());
  const actualSha = createHash("sha256").update(buf).digest("hex");
  if (actualSha !== expectedSha) {
    throw new Error(`SHA256 mismatch for node.exe: expected ${expectedSha}, got ${actualSha}`);
  }
  await writeFile(destFile, buf);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = resolve(args["repo-root"] ?? process.cwd());
  const upstreamRoot = resolve(args["upstream-root"] ?? join(repoRoot, "upstream"));
  const outDir = resolve(args["out-dir"] ?? join(repoRoot, "out"));
  const tag = args.tag;
  const commit = args.commit ?? "unknown";
  const githubRepo = args["github-repo"] ?? "";
  const nodeVersion = (args["node-version"] ?? process.version).startsWith("v")
    ? (args["node-version"] ?? process.version)
    : `v${args["node-version"]}`;

  if (!tag) {
    throw new Error("Missing required --tag argument");
  }

  const cliDist = join(upstreamRoot, "apps", "zcode-cli", "packages", "cli", "dist");
  const seaExe = join(cliDist, "zcode-windows-x64.exe");
  const cjsBundle = join(cliDist, "zcode.cjs");
  const builtinProvider = join(cliDist, "provider", "zcode-builtin.json");
  const thirdPartyNotices = join(cliDist, "THIRD-PARTY-NOTICES.md");
  const upstreamLicense = join(upstreamRoot, "LICENSE");
  const repoLicense = join(repoRoot, "LICENSE");
  const repoNotice = join(repoRoot, "NOTICE");

  for (const required of [seaExe, cjsBundle, builtinProvider, thirdPartyNotices]) {
    if (!existsSync(required)) {
      throw new Error(`Required build artifact missing: ${required}`);
    }
  }

  const stagingRoot = join(outDir, "_staging");
  await rm(outDir, { recursive: true, force: true });
  await mkdir(stagingRoot, { recursive: true });

  const licenseSource = existsSync(upstreamLicense) ? upstreamLicense : repoLicense;

  // 1. SEA package (win-x64)
  const seaStage = join(stagingRoot, "sea");
  await mkdir(join(seaStage, "agent", "provider"), { recursive: true });
  await copyFile(seaExe, join(seaStage, "agent", "zcode-agent.exe"));
  await copyFile(builtinProvider, join(seaStage, "agent", "provider", "zcode-builtin.json"));
  await copyFile(thirdPartyNotices, join(seaStage, "agent", "THIRD-PARTY-NOTICES.md"));
  await copyFile(licenseSource, join(seaStage, "LICENSE"));
  if (existsSync(repoNotice)) await copyFile(repoNotice, join(seaStage, "NOTICE"));

  const seaZipName = `zcode-agent-sea-win-x64-${tag}.zip`;
  const seaZipPath = join(outDir, seaZipName);
  zipDir(seaStage, seaZipPath);

  // 2. Node CJS bundle package (cross-platform JS bundle)
  const bundleStage = join(stagingRoot, "bundle");
  await mkdir(join(bundleStage, "agent", "provider"), { recursive: true });
  await copyFile(cjsBundle, join(bundleStage, "agent", "zcode.cjs"));
  await copyFile(builtinProvider, join(bundleStage, "agent", "provider", "zcode-builtin.json"));
  await copyFile(thirdPartyNotices, join(bundleStage, "agent", "THIRD-PARTY-NOTICES.md"));
  await copyFile(licenseSource, join(bundleStage, "LICENSE"));
  if (existsSync(repoNotice)) await copyFile(repoNotice, join(bundleStage, "NOTICE"));

  const bundleZipName = `zcode-agent-bundle-${tag}.zip`;
  const bundleZipPath = join(outDir, bundleZipName);
  zipDir(bundleStage, bundleZipPath);

  // 3. Portable Node.js runtime (win-x64)
  const nodeStage = join(stagingRoot, "node-win-x64");
  await mkdir(nodeStage, { recursive: true });
  const cachedNode = await findCachedWinNodeExe(join(cliDist, "sea-node-cache"), nodeVersion);
  const stagedNodeExe = join(nodeStage, "node.exe");
  if (cachedNode) {
    console.log(`[package-deps] reusing cached win-x64 node.exe: ${cachedNode}`);
    await copyFile(cachedNode, stagedNodeExe);
  } else {
    console.log(`[package-deps] downloading verified win-x64 node.exe (${nodeVersion})`);
    await downloadVerifiedWinNodeExe(nodeVersion, stagedNodeExe);
  }
  await writeFile(
    join(nodeStage, "NODE-LICENSE.txt"),
    [
      `Node.js ${nodeVersion} (win-x64)`,
      `Source: https://nodejs.org/dist/${nodeVersion}/win-x64/node.exe`,
      "License: MIT License (https://github.com/nodejs/node/blob/main/LICENSE)",
      "",
    ].join("\n"),
    "utf8",
  );

  const nodeZipName = `node-runtime-win-x64-${nodeVersion}.zip`;
  const nodeZipPath = join(outDir, nodeZipName);
  zipDir(nodeStage, nodeZipPath);

  await rm(stagingRoot, { recursive: true, force: true });

  const makeEntry = async (filename) => {
    const full = join(outDir, filename);
    const info = await stat(full);
    const sha256 = await sha256File(full);
    const url = githubRepo
      ? `https://github.com/${githubRepo}/releases/download/${tag}/${filename}`
      : filename;
    return { filename, size: info.size, sha256, url };
  };

  const seaEntry = await makeEntry(seaZipName);
  const bundleEntry = await makeEntry(bundleZipName);
  const nodeEntry = await makeEntry(nodeZipName);

  const manifest = {
    schemaVersion: 1,
    upstreamRepo: "zai-org/ZCode",
    upstreamTag: tag,
    upstreamCommit: commit,
    nodeVersion,
    builtAt: new Date().toISOString(),
    artifacts: {
      seaWinX64: seaEntry,
      bundle: bundleEntry,
      nodeWinX64: nodeEntry,
    },
  };

  const manifestPath = join(outDir, "manifest.json");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const manifestSha = await sha256File(manifestPath);

  const sumsLines = [
    `${seaEntry.sha256}  ${seaEntry.filename}`,
    `${bundleEntry.sha256}  ${bundleEntry.filename}`,
    `${nodeEntry.sha256}  ${nodeEntry.filename}`,
    `${manifestSha}  manifest.json`,
  ];
  await writeFile(join(outDir, "SHA256SUMS.txt"), `${sumsLines.join("\n")}\n`, "utf8");

  console.log("[package-deps] packaged artifacts:");
  for (const line of sumsLines) console.log(`  ${line}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
