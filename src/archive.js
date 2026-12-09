const fields = "id, title, body, language, duration, created, revision";
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const languageCodes = new Set(["mix", "or", "ceb", "kea", "yue", "auto", "af", "am", "ar", "as", "az", "ba", "be", "bg", "bn", "bo", "br", "bs", "ca", "cs", "cy", "da", "de", "el", "en", "es", "et", "eu", "fa", "fi", "fo", "fr", "gl", "gu", "haw", "ha", "he", "hi", "hr", "ht", "hu", "hy", "id", "is", "it", "ja", "jw", "ka", "kk", "km", "kn", "ko", "la", "lb", "ln", "lo", "lt", "lv", "mg", "mi", "mk", "ml", "mn", "mr", "ms", "mt", "my", "ne", "nl", "nn", "no", "oc", "pa", "pl", "ps", "pt", "ro", "ru", "sa", "sd", "si", "sk", "sl", "sn", "so", "sq", "sr", "su", "sv", "sw", "ta", "te", "tg", "th", "tk", "tl", "tr", "tt", "uk", "ur", "uz", "vi", "yi", "yo", "zh"]);
const reply = (data, status = 200, extra = {}) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", ...extra },
  });

export async function archive(request, db) {
  const url = new URL(request.url);
  // The same browser keeps its private archive through a random HTTP-only cookie.
  const cookie = request.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)spool_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const method = request.method;
  if (method === "GET") {
    const owner =
      cookie ||
      Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
    const rows = await db
      .prepare(
        "SELECT " +
          fields +
          " FROM transcripts WHERE owner=? ORDER BY created DESC, id",
      )
      .bind(owner)
      .all();
    const flags =
      "; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000" +
      (url.protocol === "https:" ? "; Secure" : "");
    return reply(
      rows.results,
      200,
      cookie ? {} : { "Set-Cookie": "spool_session=" + owner + flags },
    );
  }
  if (!["POST", "PUT", "DELETE"].includes(method))
    return reply({ error: "Unsupported method." }, 405, {
      Allow: "GET, POST, PUT, DELETE",
    });
  if (!cookie)
    return reply(
      { error: "Open the archive to start a browser session." },
      401,
    );
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin)
    return reply({ error: "Request origin does not match this studio." }, 403);
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    return reply({ error: "Expected JSON." }, 415);
  const data = await request.json().catch(() => null);
  if (!data || !uuid.test(data.id || ""))
    return reply({ error: "Invalid transcript ID." }, 400);
  if (
    method !== "POST" &&
    (!Number.isSafeInteger(data.revision) || data.revision < 1)
  )
    return reply({ error: "Missing edit revision." }, 400);
  const conflict = () =>
    reply(
      {
        error: "This take was changed or removed. Reopen it from the archive.",
      },
      409,
    );
  if (method === "DELETE") {
    const deleted = await db
      .prepare("DELETE FROM transcripts WHERE id=? AND owner=? AND revision=?")
      .bind(data.id, cookie, data.revision)
      .run();
    return deleted.meta.changes ? reply({ deleted: data.id }) : conflict();
  }
  const title = typeof data.title === "string" ? data.title.trim() : "";
  const body = typeof data.body === "string" ? data.body.trim() : "";
  if (
    !title ||
    title.length > 120 ||
    !body ||
    body.length > 60000 ||
    !languageCodes.has(data.language) ||
    !Number.isSafeInteger(data.duration) ||
    data.duration < 0 ||
    data.duration > 86400
  ) {
    return reply(
      { error: "Enter a title and transcript within the displayed limits." },
      400,
    );
  }
  if (method === "PUT") {
    const updated = await db
      .prepare(
        "UPDATE transcripts SET title=?,body=?,language=?,duration=?,revision=revision+1 WHERE id=? AND owner=? AND revision=? RETURNING " +
          fields,
      )
      .bind(
        title,
        body,
        data.language,
        data.duration,
        data.id,
        cookie,
        data.revision,
      )
      .first();
    return updated ? reply(updated) : conflict();
  }
  await db
    .prepare(
      "INSERT INTO transcripts (id,owner,title,body,language,duration,created) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
    )
    .bind(
      data.id,
      cookie,
      title,
      body,
      data.language,
      data.duration,
      Date.now(),
    )
    .run();
  const row = await db
    .prepare("SELECT " + fields + " FROM transcripts WHERE id=? AND owner=?")
    .bind(data.id, cookie)
    .first();
  return row ? reply(row, 201) : conflict();
}
