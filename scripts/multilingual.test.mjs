
import { test } from "node:test";
import assert from "node:assert/strict";
import { Recording } from "../public/studio/audio.js";
import { geminiToken } from "../src/gemini-token.js";
import { openLocalDb } from "../src/local-db.mjs";

// Simulated provider events:
// Verify text handling, not recognition accuracy.

const examples = [
  ["Hello", "مرحبا بالعالم", "Bonjour à tous"],
  ["こんにちは", "Welcome to the studio", "안녕하세요"],
  ["ನಮಸ್ಕಾರ", "मेरा नाम हर्ष है।", "Good morning"],
  ["Hola, ¿cómo estás?", "Guten Morgen", "Привет"],
];

// TEST 1: Mixed-language transcription

test("streaming preserves mixed scripts, accents and segment order", () => {
  for (const segments of examples) {
    let displayed = "";

    const recording = new Recording("auto", {
      replace: (t) => (displayed = t),
    });

    for (const segment of segments) {
      recording.handle({
        serverContent: {
          interimInputTranscription: {
            text: segment.slice(0, 2),
          },
        },
      });

      recording.handle({
        serverContent: {
          inputTranscription: {
            text: segment,
          },
        },
      });
    }

    assert.equal(displayed, segments.join(" "));
    assert.equal(recording.interim, "");
  }
});

// TEST 2: Automatic and manual language selection

test("auto mode does not restrict languages; manual choices use correct hints", async () => {
  const db = openLocalDb(":memory:");

  const cases = [
    ["auto", []],
    ["ar", ["ar-EG"]],
    ["ja", ["ja-JP"]],
    ["fr", ["fr-FR"]],
    ["es", ["es-419"]],
    ["kn", ["kn-IN"]],
  ];

  try {
    for (const [language, expected] of cases) {
      const request = new Request(
        "http://localhost/api/gemini/token",
        {
          method: "POST",

          headers: {
            Origin: "http://localhost",
            Cookie: "spool_session=" + "a".repeat(64),
            "Content-Type": "application/json",
          },

          body: JSON.stringify({ language }),
        }
      );

      const mock = async (_url, options) => {
        const setup = JSON.parse(
          options.body
        ).bidiGenerateContentSetup;

        assert.deepEqual(
          setup.inputAudioTranscription.languageCodes,
          expected
        );

        return Response.json({
          name: "auth_tokens/mock",
        });
      };

      const response = await geminiToken(
        request,
        { GEMINI_API_KEY: "test-only" },
        db,
        mock
      );

      assert.equal(response.status, 200, language);

      const { setup } = await response.json();

      assert.deepEqual(
        setup.inputAudioTranscription.languageCodes,
        expected
      );
    }
  } finally {
    db.close();
  }
});

// TEST 3: Manual language output preservation

test("manual recognition keeps original output without a second audio request", async () => {
  const originalFetch = globalThis.fetch;

  let displayed = "";
  let requests = 0;

  const recording = new Recording("ja", {
    replace: (t) => (displayed = t),
    meter: () => {},
    status: () => {},
    done: () => {},
  });

  try {
    globalThis.fetch = async () => {
      requests++;
      throw Error("Unexpected request");
    };

    recording.committed = ["こんにちは、世界。"];

    recording.frames = [new Float32Array(1600)];

    recording.total = 1600;

    await recording.finish(undefined, true);

    assert.equal(displayed, "こんにちは、世界。");

    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

