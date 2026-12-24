#!/usr/bin/env node
import { cp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(appRoot, "../..");
const backendRoot = path.resolve(
  process.env.SKYVIEW_BACKEND_WORKSPACE ?? path.resolve(repoRoot, "..", "tvsrt-backend"),
);
const tauriRoot = path.join(appRoot, "src-tauri");
const targetRoot = path.join(tauriRoot, "target");
const stagingRoot = path.join(targetRoot, "backend-resources");
const manifest = path.join(backendRoot, "Cargo.toml");

const services = [
  "skyview-api-gateway",
  "skyview-identity-service",
  "skyview-orders-service",
  "skyview-catalog-service",
  "skyview-kitchen-service",
  "skyview-payments-service",
  "skyview-billing-service",
  "skyview-inventory-service",
  "skyview-restaurant-service",
  "skyview-customers-service",
  "skyview-reporting-service",
  "skyview-notifications-service",
  "skyview-platform-service",
];
const serviceSourceDirs = [
  "api-gateway", "identity", "orders", "catalog", "kitchen", "payments", "billing",
  "inventory", "restaurant", "customers", "reporting", "notifications", "platform",
];

function run(command, args, options) {
  const result = spawnSync(command, args, { ...options, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!(await readdir(backendRoot)).length) {
  throw new Error(`Backend workspace is empty: ${backendRoot}`);
}

for (const serviceDir of serviceSourceDirs) {
  const source = await readFile(path.join(backendRoot, "services", serviceDir, "src", "main.rs"), "utf8");
  if (source.includes("SocketAddr::from(([0, 0, 0, 0], port))")) {
    throw new Error(`${serviceDir} still binds outside loopback; refusing to package exposed service ports`);
  }
  if (!source.includes("SocketAddr::from(([127, 0, 0, 1], port))")) {
    throw new Error(`${serviceDir} has no verified loopback listener; refusing to package an unknown bind configuration`);
  }
}

const targetRelative = path.relative(targetRoot, stagingRoot);
if (targetRelative.startsWith("..") || path.isAbsolute(targetRelative)) {
  throw new Error("Refusing to stage backend files outside the Tauri target directory");
}

const env = {
  ...process.env,
  CARGO_TARGET_DIR: targetRoot,
  CARGO_PROFILE_RELEASE_LTO: "thin",
  CARGO_PROFILE_RELEASE_CODEGEN_UNITS: "1",
  CARGO_PROFILE_RELEASE_STRIP: "symbols",
};

run(
  "cargo",
  ["build", "--manifest-path", manifest, "--workspace", "--release"],
  { cwd: backendRoot, env },
);

const releaseRoot = path.join(targetRoot, "release");
await rm(stagingRoot, { recursive: true, force: true });
await mkdir(stagingRoot, { recursive: true });
for (const service of services) {
  const source = path.join(releaseRoot, `${service}.exe`);
  const destination = path.join(stagingRoot, `${service}.exe`);
  await cp(source, destination);
}

console.log(`[tauri] staged ${services.length} backend services for the Windows installer`);
