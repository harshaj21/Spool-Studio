
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const root = new URL("../", import.meta.url);

function git(args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const files = git(["ls-files", "-z"])
  .split("\0")
  .filter(Boolean);

// TEST 1: Private environment files

test("private environment files are not tracked", () => {
  const exposed = files.filter((file) =>
    /(^|\/)\.env(?:\.|$)/i.test(file)
  );

  assert.deepEqual(
    exposed,
    [],
    "Private environment files must not be committed"
  );
});

// TEST 2: Private database records

test("local database files are not tracked", () => {
  const exposed = files.filter((file) =>
    /^data\//i.test(file) ||
    /\.(sqlite|sqlite3|db)(-wal|-shm|-journal)?$/i.test(file)
  );

  assert.deepEqual(
    exposed,
    [],
    "Private database records must not be committed"
  );
});

// TEST 3: Accidental Gemini API key exposure

test("tracked source contains no Google API key patterns", () => {
  let matches = "";

  try {
    matches = git([
      "grep",
      "--cached",
      "-l",
      "-I",
      "-E",
      "AIza[0-9A-Za-z_-]{35}",
    ]);
  } catch (error) {
    if (error.status !== 1) {
      throw error;
    }
  }

  assert.equal(
    matches.trim(),
    "",
    "Possible Google API key found in tracked files"
  );
});
