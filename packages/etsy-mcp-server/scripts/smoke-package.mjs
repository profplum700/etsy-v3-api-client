import assert from "node:assert/strict";
import { execFileSync, execSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageDirectory = fileURLToPath(new URL("..", import.meta.url));
const coreDirectory = fileURLToPath(new URL("../../..", import.meta.url));
const manifest = JSON.parse(await readFile(join(packageDirectory, "package.json"), "utf8"));
const coreManifest = JSON.parse(await readFile(join(coreDirectory, "package.json"), "utf8"));
const expectedTools = ["etsy_get_my_shop", "etsy_list_active_listings", "etsy_get_listing_inventory", "etsy_get_listing"];
const temporaryDirectory = await mkdtemp(join(tmpdir(), "etsy-mcp-package-"));
const tar = process.platform === "win32" ? "tar.exe" : "tar";

async function packPackage(directory, { name, version }) {
  execSync("pnpm pack", { cwd: directory, stdio: "inherit", timeout: 120_000 });
  const filename = name.replace(/^@/, "").replace("/", "-") + "-" + version + ".tgz";
  await copyFile(join(directory, filename), join(temporaryDirectory, filename));
  await rm(join(directory, filename));
  return filename;
}

const fileDependency = (filename) => `file:${join(temporaryDirectory, filename).replaceAll("\\", "/")}`;

async function checkStdio(cli) {
  const child = spawn(process.execPath, [cli, "serve"], {
    cwd: temporaryDirectory,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const pending = new Map();
  let nextId = 1;
  let buffer = "";
  let failure;
  let receivedBytes = 0;
  const fail = (message) => {
    failure ??= new Error(message);
    for (const request of pending.values()) request.reject(failure);
    pending.clear();
  };
  child.on("error", () => fail("Installed server could not start."));
  child.stdin.on("error", () => fail("Installed server closed its protocol input unexpectedly."));
  child.on("exit", () => fail("Installed server exited before the protocol check finished."));
  child.stderr.resume();
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    receivedBytes += Buffer.byteLength(chunk);
    if (receivedBytes > 262_144) {
      fail("Installed server exceeded the smoke-test output limit.");
      child.kill();
      return;
    }
    buffer += chunk;
    let boundary;
    while ((boundary = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 1);
      try {
        const response = JSON.parse(line);
        assert.equal(response.jsonrpc, "2.0");
        const request = pending.get(response.id);
        if (request) {
          pending.delete(response.id);
          if (response.error) request.reject(new Error("Installed server returned an MCP protocol error."));
          else request.resolve(response.result);
        }
      } catch {
        fail("Installed server wrote non-protocol data to stdout.");
      }
    }
  });
  const send = (message) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const request = (method, params = {}) => new Promise((resolve, reject) => {
    if (failure) return reject(failure);
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });
  const timeout = setTimeout(() => {
    fail("Installed server did not finish its MCP handshake within 20 seconds. Check the OS keyring session.");
    child.kill();
  }, 20_000);
  try {
    const initialized = await request("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "etsy-package-smoke", version: "1.0.0" },
    });
    assert.equal(initialized.serverInfo.name, "etsy-mcp-server");
    assert.equal(initialized.serverInfo.version, manifest.version);
    assert.equal(typeof initialized.protocolVersion, "string");
    assert.ok(initialized.capabilities.tools);
    assert.match(initialized.instructions, /etsy_get_listing\b/);
    send({ method: "notifications/initialized" });
    const { tools, nextCursor } = await request("tools/list");
    assert.equal(nextCursor, undefined);
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [...expectedTools].sort());
    for (const tool of tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.destructiveHint, false);
      assert.equal(tool.annotations.idempotentHint, true);
      assert.equal(tool.inputSchema.type, "object");
    }
    await request("ping");
    assert.equal(failure, undefined);
    console.log("PASS installed stdio initialize, tools/list, read-only annotations, and ping (no Etsy requests).");
  } finally {
    clearTimeout(timeout);
    child.stdin.end();
    await new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      const stop = setTimeout(() => child.kill(), 3_000);
      child.once("exit", () => { clearTimeout(stop); resolve(); });
    });
  }
}

try {
  const filename = await packPackage(packageDirectory, manifest);
  const files = execFileSync(tar, ["-tf", filename], { cwd: temporaryDirectory, encoding: "utf8" }).trim().split(/\r?\n/);
  for (const file of files) {
    assert.match(file, /^package\/(?:package\.json|README\.md|LICENSE(?:\.md)?|dist\/[\w.-]+\.(?:js|d\.ts)(?:\.map)?)$/, "Unexpected file in npm archive");
  }
  assert.ok(files.includes("package/dist/cli.js"));
  const packedManifest = JSON.parse(execFileSync(tar, ["-xOf", filename, "package/package.json"], { cwd: temporaryDirectory, encoding: "utf8" }));
  assert.equal(packedManifest.name, manifest.name);
  assert.equal(packedManifest.version, manifest.version);
  assert.equal(packedManifest.bin["etsy-mcp-server"], "./dist/cli.js");
  assert.equal(packedManifest.engines.node, ">=24.0.0");
  for (const value of Object.values(packedManifest.dependencies)) assert.doesNotMatch(value, /^(workspace:|file:|link:)/);
  assert.equal(packedManifest.dependencies["@profplum700/etsy-v3-api-client"], manifest.dependencies["@profplum700/etsy-v3-api-client"].replace(/^workspace:/, ""));
  const integrity = createHash("sha512").update(await readFile(join(temporaryDirectory, filename))).digest("base64");
  console.log(`PASS packed ${manifest.name}@${manifest.version}, ${files.length} allowed files, sha512-${integrity}`);
  // Install the core package from this workspace too: a release PR depends on a core version that is not on npm yet.
  const coreFilename = await packPackage(coreDirectory, coreManifest);
  await writeFile(join(temporaryDirectory, "package.json"), JSON.stringify({
    name: "etsy-mcp-package-smoke",
    private: true,
    dependencies: {
      [manifest.name]: fileDependency(filename),
      [coreManifest.name]: fileDependency(coreFilename),
    },
  }));
  execSync("npm install --omit=dev --no-audit --no-fund --package-lock=false", {
    cwd: temporaryDirectory, stdio: "inherit", timeout: 180_000,
  });
  const installedDirectory = join(temporaryDirectory, "node_modules", "@profplum700", "etsy-mcp-server");
  const installedManifest = JSON.parse(await readFile(join(installedDirectory, "package.json"), "utf8"));
  assert.deepEqual(installedManifest, packedManifest);
  const installedCore = createRequire(join(installedDirectory, "package.json")).resolve(coreManifest.name);
  assert.doesNotMatch(installedCore, /etsy-mcp-server/, "npm nested another core version instead of using the packed one");
  const binCommand = process.platform === "win32"
    ? "node_modules\\.bin\\etsy-mcp-server.cmd --help"
    : "./node_modules/.bin/etsy-mcp-server --help";
  const help = execSync(binCommand, { cwd: temporaryDirectory, encoding: "utf8", timeout: 20_000 });
  assert.match(help, /Etsy MCP server \(local stdio, read-only\)/);
  assert.match(help, /etsy-mcp-server serve/);
  console.log(`PASS clean npm production install and installed executable on ${process.platform}/${process.arch}, Node ${process.version}.`);
  const installedCli = join(installedDirectory, "dist", "cli.js");
  for (const invokedPath of ["-", join(temporaryDirectory, "missing-wrapper.js")]) {
    const imported = spawnSync(process.execPath, ["--input-type=module", "-e",
      `process.argv[1] = ${JSON.stringify(invokedPath)}; await import(${JSON.stringify(pathToFileURL(installedCli).href)}); console.log("imported");`,
    ], { cwd: temporaryDirectory, encoding: "utf8", timeout: 20_000, windowsHide: true });
    assert.equal(imported.status, 0, imported.stderr);
    assert.equal(imported.stdout.trim(), "imported");
  }
  console.log("PASS installed CLI import with stdin and missing-wrapper entry paths.");
  await checkStdio(installedCli);
  const diagnostic = spawnSync(process.execPath, [installedCli, "doctor", "--json"], {
    cwd: temporaryDirectory, encoding: "utf8", timeout: 20_000, windowsHide: true,
  });
  assert.equal(diagnostic.error, undefined);
  assert.equal(diagnostic.stderr, "");
  const report = JSON.parse(diagnostic.stdout);
  assert.equal(report.schema_version, 1);
  assert.equal(diagnostic.status, report.ok ? 0 : 1);
  assert.ok(report.checks.some((check) => check.code === "STORE_READABLE"));
  console.log("PASS installed doctor JSON and exit status (offline only).");
  await rename(join(temporaryDirectory, "node_modules", "@napi-rs", "keyring"), join(temporaryDirectory, "removed-keyring"));
  const broken = spawnSync(process.execPath, [installedCli, "doctor", "--json"], {
    cwd: temporaryDirectory, encoding: "utf8", timeout: 20_000, windowsHide: true,
  });
  assert.equal(broken.error, undefined);
  assert.equal(broken.status, 1);
  assert.equal(broken.stderr, "");
  const brokenReport = JSON.parse(broken.stdout);
  assert.equal(brokenReport.ok, false);
  assert.equal(brokenReport.checks.at(-1).code, "NATIVE_LOAD_FAILED");
  assert.ok(!broken.stdout.includes(temporaryDirectory));
  assert.match(execFileSync(process.execPath, [installedCli, "--help"], { encoding: "utf8", timeout: 20_000 }), /doctor/);
  console.log("PASS installed doctor and help with missing native dependency; no raw loader error escaped.");
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
