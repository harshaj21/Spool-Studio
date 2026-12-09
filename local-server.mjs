import { createServer } from "node:http";
import { mkdirSync, createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { geminiToken, geminiFinalize } from "./src/gemini-token.js";
import { archive } from "./src/archive.js";
import { openLocalDb } from "./src/local-db.mjs";
const root = fileURLToPath(new URL("./public/", import.meta.url));
const data = fileURLToPath(new URL("./data/", import.meta.url));
mkdirSync(data, { recursive: true });
const db = openLocalDb(resolve(data, "studio.sqlite"));
const portArg = process.argv.indexOf("--port");
const port = Number(
  portArg > -1 ? process.argv[portArg + 1] : process.env.PORT || 4173,
);
const hostArg = process.argv.indexOf("--host");
const host = hostArg > -1 ? process.argv[hostArg + 1] : "127.0.0.1";
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".json": "application/json",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".zip": "application/zip",
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://" + req.headers.host);
    if (["/api/transcripts", "/api/gemini/token", "/api/gemini/finalize"].includes(url.pathname)) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (url.pathname === "/api/gemini/finalize" ? 3840044 : 400000)) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const request = new Request(url, {
          method: req.method,
          headers: req.headers,
          body: size ? Buffer.concat(chunks) : undefined,
        });
      const r = url.pathname === "/api/gemini/finalize" ? await geminiFinalize(request, process.env, db) : url.pathname === "/api/gemini/token" ? await geminiToken(request, process.env, db) : await archive(request, db);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(await r.text());
      return;
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405).end();
      return;
    }
    const file = resolve(
      root,
      "." +
        decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname),
    );
    if (!file.startsWith(resolve(root) + sep)) {
      res.writeHead(404).end();
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": mime[extname(file)] || "application/octet-stream",
      "Content-Length": info.size,
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(e.code === "ENOENT" ? 404 : 500).end();
  }
});
server.listen(port, host, () =>
  console.log("Spool Studio is listening at http://" + host + ":" + port),
);
