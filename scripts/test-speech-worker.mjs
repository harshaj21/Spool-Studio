// Exercise the deployed browser bundle against a local filesystem-backed HTTP fetch shim.
// Usage: node scripts/test-speech-worker.mjs mono-16k-float32.raw [en|hi|kn|auto] [studio-dir]
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { webcrypto } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
const args = process.argv.slice(2);
if (!args[0])
  throw new Error(
    "Supply a mono, 16 kHz, float32 little-endian raw speech file.",
  );
const studio = resolve(
  args[2] || fileURLToPath(new URL("../public/studio", import.meta.url)),
);
const data = await readFile(args[0]);
const audio = new Float32Array(
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
);
const origin = "https://spool.example";
const proc = globalThis.process;
globalThis.process = undefined; // Select the bundle's actual browser WASM backend.
globalThis.self = globalThis;
globalThis.location = new URL("/studio/speech-worker.js", origin);
globalThis.importScripts = () => {
  throw new Error("Unexpected classic worker import");
};
if (!globalThis.crypto) globalThis.crypto = webcrypto;
globalThis.fetch = async (input) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
    origin,
  );
  if (url.origin !== origin || !url.pathname.startsWith("/studio/"))
    throw new Error("Unexpected network request " + url);
  const path = resolve(studio, "." + url.pathname.slice("/studio".length));
  if (!path.startsWith(studio + sep)) throw new Error("Invalid path");
  try {
    const bytes = await readFile(path);
    return new Response(bytes, {
      headers: { "Content-Length": String(bytes.length) },
    });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return new Response("", { status: 404 });
  }
};
let last;
globalThis.postMessage = (message) => {
  if (message.type === "error") proc.exitCode = 1;
  if (message.type !== "progress") console.log(message);
  last = message;
};
await import(pathToFileURL(resolve(studio, "speech-worker.js")));
await self.onmessage({ data: { type: "load" } });
if (last?.type === "ready") {
  await self.onmessage({
    data: { type: "transcribe", audio, language: args[1] || "en" },
  });
  if (last?.type !== "result" || !last.text) proc.exitCode = 1;
}
globalThis.process = proc;
