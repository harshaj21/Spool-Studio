import { cp, mkdir, writeFile, rm } from "node:fs/promises";
await rm("dist", { recursive: true, force: true });
await mkdir("dist/server", { recursive: true });
await cp("public", "dist/client", { recursive: true });
await cp("src/archive.js", "dist/server/archive.js");
await cp("src/gemini-token.js", "dist/server/gemini-token.js");
await rm("dist/client/spool-studio-source.zip", {force:true});
await cp("src/worker.js", "dist/server/index.js");
try {
  await cp(".openai", "dist/.openai", { recursive: true });
  await cp("drizzle", "dist/.openai/drizzle", { recursive: true });
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const config = {
  name: "spool-studio",
  main: "index.js",
  compatibility_date: "2025-04-01",
  assets: { directory: "../client", binding: "ASSETS" },
  d1_databases: [
    {
      binding: "DB",
      database_name: "spool-studio",
      database_id: "00000000-0000-4000-8000-000000000000",
    },
  ],
};
await writeFile("dist/server/wrangler.json", JSON.stringify(config));
