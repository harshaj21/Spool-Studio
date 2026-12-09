/* Runs the quantized, multilingual Whisper Tiny model on this device. */
import { env, pipeline } from "./transformers.min.js";

const ASSETS = new URL("./whisper-5332fcc3/", self.location.href);
const CACHE = "spool-whisper-5332fcc3-ort114-v1";
const nativeFetch = self.fetch.bind(self);
const progress = (message) => self.postMessage({ type: "progress", message });
import { codes } from "./languages.js";
const languages = new Set(codes);
let recognizer;
let boot;
let busy = false;
const labels = {
  "encoder_model_quantized.onnx": "Speech model",
  "decoder_model_merged_quantized.onnx": "Language model",
  "ort-wasm-simd.wasm": "Speech runtime",
};
let partsManifest;
let cache;

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = new URL("models/", ASSETS).href;
env.useBrowserCache = false; // A revision-specific cache also covers the WebAssembly runtime below.
env.backends.onnx.wasm.wasmPaths = new URL("runtime/", ASSETS).href;
env.backends.onnx.wasm.numThreads = 1; // Works without cross-origin isolation on the host.
env.backends.onnx.wasm.simd = true;
env.backends.onnx.wasm.proxy = false;

async function loadManifest() {
  const response = await nativeFetch(new URL("manifest.json", ASSETS));
  if (!response.ok)
    throw new Error(
      "The speech engine manifest could not be loaded. Please retry.",
    );
  return response.json();
}

// ONNX expects a single response per graph. Reassemble the deployment-sized files in order.
async function openAsset(url, options) {
  const key = url.href.slice(ASSETS.href.length);
  const cached = await cache?.match(url.href).catch(() => undefined);
  if (cached) return cached;
  const specification = partsManifest[key];
  let result;
  if (specification) {
    const bytes = new Uint8Array(specification.bytes);
    let offset = 0;
    for (const part of specification.parts) {
      const response = await nativeFetch(new URL(part, url));
      if (!response.ok)
        throw new Error(
          "A speech engine download was interrupted. Please retry.",
        );
      const chunk = new Uint8Array(await response.arrayBuffer());
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
      progress(
        labels[key.split("/").pop()] +
          " · " +
          Math.round((100 * offset) / bytes.length) +
          "%",
      );
    }
    if (offset !== specification.bytes)
      throw new Error("Incomplete speech engine download. Please retry.");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const checksum = Array.from(digest, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    if (checksum !== specification.sha256)
      throw new Error("Speech engine checksum mismatch. Please retry.");
    result = new Response(bytes, {
      headers: {
        "Content-Type": key.endsWith(".wasm")
          ? "application/wasm"
          : "application/octet-stream",
        "Content-Length": String(bytes.length),
      },
    });
  } else {
    result = await nativeFetch(url, options);
  }
  if (result.ok && cache) {
    // Storage pressure or private browsing can disable persistent caching.
    try {
      await cache.put(url.href, result.clone());
    } catch {}
  }
  return result;
}

self.fetch = async (input, options) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
    self.location.href,
  );
  if (url.href.startsWith(ASSETS.href) && partsManifest)
    return openAsset(url, options);
  return nativeFetch(input, options);
};

async function getRecognizer() {
  if (recognizer) return recognizer;
  if (!boot) {
    boot = (async () => {
      progress("Preparing multilingual speech engine…");
      partsManifest = await loadManifest();
      try {
        cache = await self.caches?.open(CACHE);
      } catch {}
      recognizer = await pipeline(
        "automatic-speech-recognition",
        "whisper-tiny",
        {
          quantized: true,
          local_files_only: true,
        },
      );
      return recognizer;
    })().catch((error) => {
      boot = undefined;
      throw error;
    });
  }
  return boot;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      await getRecognizer();
      self.postMessage({ type: "ready" });
      return;
    }
    if (data.type !== "transcribe") return;
    if (busy)
      throw new Error("The previous speech segment is still processing.");
    if (
      !(data.audio instanceof Float32Array) ||
      !data.audio.length ||
      data.audio.length > 480000
    ) {
      throw new Error("Expected up to 30 seconds of mono 16 kHz audio.");
    }
    if (data.language !== "auto" && !languages.has(data.language))
      throw new Error("Unknown language.");
    busy = true;
    try {
      const transcribe = await getRecognizer();
      const options = {
        task: "transcribe",
        max_new_tokens: 112,
        do_sample: false,
        no_repeat_ngram_size: 4,
      };
      if (data.language !== "auto") options.language = data.language;
      const { text } = await transcribe(data.audio, options);
      self.postMessage({ type: "result", text: text.trim() });
    } finally {
      busy = false;
    }
  } catch (error) {
    self.postMessage({
      type: "error",
      message: error?.message || "Speech recognition failed.",
    });
  }
};
