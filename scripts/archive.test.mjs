import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archive } from "../src/archive.js";
import { openLocalDb } from "../src/local-db.mjs";
test("a private archive supports CRUD, retries, Unicode, restart and stale-edit checks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "spool-test-")),
    file = join(dir, "db.sqlite");
  let db = openLocalDb(file);
  function send(method, cookie, payload) {
    const headers = { "Content-Type": "application/json" };
    if (cookie) headers.Cookie = cookie;
    return archive(
      new Request("https://studio.test/api/transcripts", {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined,
      }),
      db,
    );
  }
  try {
    const a = (await send("GET")).headers.get("Set-Cookie").split(";")[0];
    const b = (await send("GET")).headers.get("Set-Cookie").split(";")[0];
    const entry = {
      id: crypto.randomUUID(),
      title: "Soundcheck",
      body: "आज studio ready है।",
      language: "auto",
      duration: 6,
    };
    assert.equal((await send("POST", null, entry)).status, 401);
    assert.equal((await send("POST", a, entry)).status, 201);
    await send("POST", a, entry);
    assert.equal((await (await send("GET", a)).json()).length, 1);
    assert.deepEqual(await (await send("GET", b)).json(), []);
    assert.equal((await send("PUT", b, { ...entry, revision: 1 })).status, 409);
    const edit = await (
      await send("PUT", a, {
        ...entry,
        revision: 1,
        body: "The meeting कल है।",
      })
    ).json();
    assert.equal(edit.revision, 2);
    assert.equal((await send("PUT", a, { ...entry, revision: 1 })).status, 409);
    db.close();
    db = openLocalDb(file);
    assert.equal((await (await send("GET", a)).json())[0].body, edit.body);
    assert.equal(
      (await send("DELETE", a, { id: entry.id, revision: 2 })).status,
      200,
    );
    assert.deepEqual(await (await send("GET", a)).json(), []);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("archive rejects invalid records without storing them", async () => {
  const db = openLocalDb(":memory:");
  const url = "https://studio.test/api/transcripts";

  try {
    const session = await archive(new Request(url), db);
    const cookie = session.headers.get("Set-Cookie").split(";")[0];

    const valid = {
      id: crypto.randomUUID(),
      title: "Validation test",
      body: "Hello",
      language: "auto",
      duration: 4,
    };

    for (const invalid of [
      { id: "invalid-id" },
      { title: " " },
      { title: "a".repeat(121) },
      { body: "" },
      { language: "invalid-language" },
      { duration: -1 },
      { duration: 1.5 },
    ]) {
      const response = await archive(new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({ ...valid, ...invalid }),
      }), db);

      assert.equal(response.status, 400, JSON.stringify(invalid));
    }

    const response = await archive(new Request(url, {
      headers: { Cookie: cookie },
    }), db);

    assert.deepEqual(await response.json(), []);

  } finally {
    db.close();
  }
});
