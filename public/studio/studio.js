import { Recording } from "./audio.js";
import { Recording as OfflineRecording } from "./whisper-audio.js";
import { icon } from "./icons.js";
const $ = (id) => document.getElementById(id);
const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => el.replaceWith(icon(el.dataset.icon)));
import { langs, codes, cloudCodes } from "./languages.js";
let offlineMode=false;
let cloudConsent=false;
try {offlineMode=localStorage.getItem("spool-engine")==="offline";} catch {}
function configureEngine(){
  const previous=$("language").value;
  $("language").replaceChildren();
  for(const code of ["auto", ...[...(offlineMode?codes:cloudCodes)].sort((a,b)=>langs[a].localeCompare(langs[b]))]){
    const option=node("option",code==="auto"&&offlineMode?"Auto-detect (Whisper)":langs[code]);option.value=code;$("language").append(option);
  }
  $("language").value=[...$("language").options].some(o=>o.value===previous)?previous:"auto";
  $("engine-name").textContent=offlineMode?"On-device Whisper":"Gemini Live";
  $("engine-note").textContent=offlineMode?"Audio stays on your device":"Audio is sent to Google";
  $("progress").textContent=offlineMode?"On-device Whisper":"Gemini Live";
}
configureEngine();
const formatTime = (s) =>
  [Math.floor(s / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
const captions =
  "This is a studio sound check. The microphone is ready. Every word has a place on the page.";
const state = {
  mode: "Standby",
  rows: [],
  archive: "loading",
  take: null,
  clip: null,
  body: "",
  language: "auto",
  duration: 0,
  saved: null,
  pendingId: null,
  isSample: false,
  dialogBusy: false,
};
const modal = $("modal");
modal.setAttribute("aria-labelledby", "dialog-title");
// Start the original looping tape animation automatically.
// Users can pause it from Studio guide without a visible hero control.
let moving = true;
try { moving = localStorage.getItem("spool-reel-motion") !== "off"; } catch {}
function reels() {
  const deck = $("deck");
  const src = moving ? "/studio/recorder-motion.webp" : "/studio/recorder.webp";
  if (deck.getAttribute("src") !== src) deck.src = src;
  const text = moving ? "Pause reel animation" : "Play reel animation";
  $("motion").setAttribute("aria-label", text);
  $("motion").title = text;
  $("motion").replaceChildren(icon(moving ? "pause" : "play"));
}
function toggleReels() {
  moving = !moving;
  try { localStorage.setItem("spool-reel-motion", moving ? "on" : "off"); } catch {}
  reels();
}
$("motion").onclick = toggleReels;
reels();
function nav() {
  const archive=location.hash==="#archive";
  $("studio-view").hidden=archive; $("archive").hidden=!archive;
  if (!archive) requestAnimationFrame(() => paint());
  document.body.classList.remove("nav-open");
  window.scrollTo(0,0);
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.classList.toggle(
        "active",
        a.hash === (location.hash === "#archive" ? "#archive" : "#studio"),
      ),
    );
}
window.addEventListener("hashchange", nav);
nav();
$("collapse").onclick=()=>{if(matchMedia("(max-width:800px)").matches){document.body.classList.remove("nav-open");return;}const collapsed=document.body.classList.toggle("collapsed"); $("collapse").textContent=collapsed?"›":"‹"; $("collapse").setAttribute("aria-label",collapsed?"Expand sidebar":"Collapse sidebar");};
function theme(dark){document.documentElement.dataset.theme=dark?"dark":"light"; $("theme").lastElementChild.textContent=dark?"Light mode":"Dark mode";try{localStorage.setItem("spool-theme",dark?"dark":"light")}catch{}}
try{theme(localStorage.getItem("spool-theme")==="dark")}catch{}
$("theme").onclick=()=>theme(document.documentElement.dataset.theme!=="dark");

function notify(message) {
  $("notice").textContent = message || "";
  $("notice").hidden = !message;
}
function flashError(message) {
  $("error").textContent = message;
  $("error").hidden = false;
}
function button(text, fn, style = "smallbutton") {
  const el = node("button", text, style);
  el.type = "button";
  el.onclick = fn;
  return el;
}
function close() {
  if (!state.dialogBusy) modal.close();
}
$("close").onclick = close;
modal.addEventListener("cancel", (e) => {
  if (state.dialogBusy) e.preventDefault();
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) close();
});
function show(title, content, actions) {
  $("dialog-title").textContent = title;
  $("dialog-body").replaceChildren(...content);
  $("actions").replaceChildren(...actions);
  $("error").hidden = true;
  if (!modal.open) modal.showModal();
}
function field(text, el) {
  const label = node("label", text);
  label.append(el);
  return label;
}
async function request(method, data) {
  const r = await fetch("/api/transcripts", {
    method,
    cache: "no-store",
    ...(data
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  if (!r.ok) {
    const detail = await r.json().catch(() => ({}));
    throw Error(
      detail.error || "The archive could not be reached. Please retry.",
    );
  }
  return r.json();
}
let opening;
async function loadArchive() {
  if (opening) return opening;
  opening = (async () => {
    try {
      state.rows = await request("GET");
      state.archive = "ready";
    } catch {
      state.archive = "error";
    }
    renderArchive();
  })().finally(() => {
    opening = null;
  });
  return opening;
}
function renderArchive() {
  $("library-count").textContent=state.rows.length;
  const out = $("entries");
  out.replaceChildren();
  if (state.archive === "loading") {
    out.textContent = "Opening your archive…";
    return;
  }
  const q = $("query").value.toLocaleLowerCase().trim();
  const matches = state.rows.filter((r) =>
    (r.title + " " + r.body + " " + langs[r.language])
      .toLocaleLowerCase()
      .includes(q),
  );
  if (state.archive === "error" || !matches.length) {
    const empty = node("div", undefined, "empty"),
      tile = node("span", undefined, "tile"),
      desc = node("div");
    tile.append(icon("tape"));
    const failed = state.archive === "error";
    desc.append(
      node(
        "h3",
        failed
          ? "Your archive couldn’t load"
          : q
            ? "No matching transcripts"
            : "Your archive is ready",
      ),
      node(
        "p",
        failed
          ? "Your current draft is still in the editor."
          : q
            ? "Try a different title or phrase."
            : "Saved takes will appear here. Open one to read, edit, or delete it.",
      ),
    );
    empty.append(tile, desc);
    if (failed) empty.append(button("Retry", loadArchive));
    out.append(empty);
    return;
  }
  const date = new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  for (const rec of matches) {
    const row = button("", () => view(rec), "row"),
      tile = node("span", undefined, "tile"),
      detail = node("span", undefined, "rowbody");
    detail.append(node("strong", rec.title), node("small", rec.body));
    tile.append(icon("tape"));
    row.append(
      tile,
      detail,
      node(
        "span",
        langs[rec.language] +
          " · " +
          date.format(rec.created) +
          " · " +
          formatTime(rec.duration),
        "meta",
      ),
    );
    out.append(row);
  }
}
$("query").oninput = renderArchive;
function preserve() {
  try {
    sessionStorage.setItem(
      "spool-draft",
      JSON.stringify({
        body: $("draft").value,
        title: $("draft-title").value,
        duration: state.duration,
        language: state.language,
        saved: state.saved,
        isSample: state.isSample,
      }),
    );
  } catch {}
}
function updateEditor() {
  const n = $("draft").value.trim().split(/\s+/u).filter(Boolean).length;
  const active = state.mode !== "Standby";
  $("count").textContent = n + " " + (n === 1 ? "word" : "words");
  $("characters").textContent = [...$("draft").value].length + " characters";
  $("copy").disabled = $("save").disabled = $("txt").disabled = $("pdf").disabled = active || !n;
  $("draft-title").readOnly=active; $("new").disabled=active; $("upload").disabled=active;
  $("draft").readOnly = active;
  $("draft-state").textContent =
    state.mode === "Playback"
      ? "Sample captions"
      : active
        ? "Transcribing"
        : n
          ? "Editable transcript"
          : "Ready for input";
  $("timer").textContent = formatTime(state.duration);
  preserve();
}
$("draft").oninput = updateEditor;
$("draft-title").oninput=preserve;
function setMode(mode, detail) {
  state.mode = mode;
  document.body.classList.toggle("capturing", mode === "Recording" || mode === "Playback");
  const idle = mode === "Standby";
  $("state").lastElementChild.textContent = mode;
  $("state").classList.toggle("on", !idle);
  $("record").replaceChildren(
    icon(idle ? "mic" : "stop"),
    node(
      "span",
      idle
        ? "Start recording"
        : mode === "Recording"
          ? "Stop recording"
          : mode === "Finishing"
            ? "Finishing…"
            : mode === "Playback"
              ? "Stop sample"
              : "Cancel",
    ),
  );
  $("record").disabled = mode === "Finishing";
  $("sample").disabled = $("language").disabled = !idle;
  $("progress").textContent = detail || (offlineMode ? "On-device Whisper" : "Gemini Live");
  updateEditor();
}
function finished(message) {
  state.take = null;
  state.clip = null;
  setLevel(0);
  setMode("Standby");
  if (message) notify(message);
}
function start(action, file) {
  close();
  notify("");
  state.originalTranscript = null;
  state.saved = null;
  state.pendingId = crypto.randomUUID();
  state.isSample = action === "sample" || action === "test";
  state.duration = 0;
  $("draft").value = "";
  $("draft-title").value = file ? file.name.replace(/\.[^.]+$/, "").slice(0,120) : "";
  state.language = action === "record" || action === "upload" || action === "new" ? $("language").value : "en";
  if(action==="new"){location.hash="#studio";setMode("Standby");$("draft").focus();return;}
  if (action === "sample") {
    setMode("Playback", "Prepared sample captions");
    const audio = new Audio("/studio/soundcheck.wav");
    state.clip = audio;
    const tokens = captions.split(" ");
    audio.ontimeupdate = () => {
      if (state.clip !== audio) return;
      const t = audio.currentTime;
      state.duration = Math.floor(t);
      $("draft").value = tokens
        .slice(0, Math.ceil((t / (audio.duration || 5.935)) * tokens.length))
        .join(" ");
      setLevel(0.18 + 0.6 * Math.abs(Math.sin(t * 8) * Math.cos(t * 3)));
      updateEditor();
    };
    audio.onended = () => {
      if (state.clip !== audio) return;
      state.duration = Math.round(audio.duration);
      $("draft").value = captions;
      finished();
    };
    audio.onerror = () =>
      finished("The sample audio could not load. Try again.");
    audio
      .play()
      .catch(() => finished("Your browser could not play the sample."));
    return;
  }
  setMode("Preparing", "Starting the speech engine…");
  const Engine = offlineMode ? OfflineRecording : Recording;
  const take = new Engine(state.language, {
    status: setMode,
    time: (s) => {
      if (state.duration !== s) {
        state.duration = s;
        $("timer").textContent = formatTime(s);
      }
    },
    meter: setLevel,
    replace: (t) => { $("draft").value=t; updateEditor(); },
    text: (t) => {
      $("draft").value = [$("draft").value, t].filter(Boolean).join(" ");
      updateEditor();
    },
    done: finished,
    original: (raw, refined) => { state.originalTranscript = {raw, refined}; },
  });
  state.take = take;
  void take.start(action === "test", file);
}
function begin(action, file) {
  if (state.mode !== "Standby") return;
  if (!offlineMode && ["record","upload","test"].includes(action) && !cloudConsent) {
    show("Use cloud recognition?", [node("p", "Your microphone or uploaded audio will be sent to Google Gemini for transcription. Auto-detect also sends the recording through the application server to Google for a second language-preserving pass. Google may use free-tier API data to improve its products. Do not submit sensitive or confidential recordings. You can choose the offline engine in Studio guide instead.")], [button("Continue",()=>{cloudConsent=true;close();begin(action,file);},"primary"),button("Cancel",close)]);
    return;
  }
  const current = $("draft").value.trim();
  if ((current || $("draft-title").value.trim()) && (current !== (state.saved?.body || "") || $("draft-title").value !== (state.saved?.title || ""))) {
    show(
      "Start a new take?",
      [
        node(
          "p",
          "This will replace your unsaved draft. You can keep this take and save it first.",
        ),
      ],
      [
        button("Replace draft", () => start(action, file), "primary"),
        button("Keep draft", close),
      ],
    );
    return;
  }
  start(action, file);
}
$("record").onclick = () => {
  if (state.clip) {
    state.clip.pause();
    finished();
  } else if (state.take) {
    state.take.stop();
  } else begin("record");
};
$("sample").onclick = () => begin("sample");
$("new").onclick=()=>begin("new");
$("upload").onclick=()=>$("audio-file").click();
$("audio-file").onchange=()=>{const file=$("audio-file").files[0];$("audio-file").value="";if(!file)return;if(file.size>20*1024*1024){notify("Choose an audio file under 20 MB.");return;}begin("upload",file);};
function exportTXT(title,body){const url=URL.createObjectURL(new Blob([body],{type:"text/plain;charset=utf-8"}));const a=node("a");a.href=url;a.download=(title||"transcript").replace(/[\\/:*?"<>|]/g,"_")+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportPDF(title,body,language,duration){const sheet=$("print-sheet");sheet.replaceChildren(node("h1",title||"Untitled transcript"),node("p",`Spool Studio · ${langs[language]||language} · ${formatTime(duration)}`),node("div",body,"print-body"));const wasOpen=modal.open;if(wasOpen)modal.close();sheet.hidden=false;try{window.print();}finally{sheet.hidden=true;if(wasOpen)modal.showModal();}}
$("txt").onclick=()=>exportTXT($("draft-title").value,$("draft").value);
$("pdf").onclick=()=>exportPDF($("draft-title").value,$("draft").value,state.language,state.duration);
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notify("Transcript copied.");
  } catch {
    notify("Select the text in the editor and copy it using your keyboard.");
  }
}
$("copy").onclick = () => copy($("draft").value);

async function change(method, payload, success) {
  if (state.dialogBusy) return;
  state.dialogBusy = true;
  $("error").hidden = true;
  const controls = [...$("actions").querySelectorAll("button")];
  controls.forEach((b) => (b.disabled = true));
  try {
    if (state.archive !== "ready") {
      await loadArchive();
      if (state.archive !== "ready")
        throw Error("The archive is unavailable. Your draft is still here.");
    }
    const result = await request(method, payload);
    state.rows = state.rows.filter((row) => row.id !== payload.id);
    if (method !== "DELETE") state.rows.unshift(result);
    state.rows.sort((a, b) => b.created - a.created);
    success(result);
    renderArchive();
    updateEditor();
    modal.close();
  } catch (e) {
    flashError(e.message);
    void loadArchive();
  } finally {
    state.dialogBusy = false;
    controls.forEach((b) => (b.disabled = false));
  }
}
function saveForm(entry, fromArchive = false) {
  const title = node("input");
  title.maxLength = 120;
  title.required = true;
  const text = fromArchive ? entry.body : $("draft").value;
  title.value =
    (fromArchive ? entry?.title : $("draft-title").value.trim() || entry?.title) ||
    (state.isSample
      ? "Studio soundcheck"
      : text.split(/\s+/).slice(0, 6).join(" ").slice(0, 120));
  const content = [field("Title", title)],
    editor = node("textarea");
  if (fromArchive) {
    editor.maxLength = 60000;
    editor.value = text;
    content.push(field("Transcript", editor));
  }
  function save() {
    const body = (fromArchive ? editor.value : $("draft").value).trim();
    if (!title.value.trim() || !body) {
      flashError("Enter a title and some transcript text.");
      return;
    }
    state.pendingId ||= crypto.randomUUID();
    const payload = {
      id: entry?.id || state.pendingId,
      title: title.value.trim(),
      body,
      language: fromArchive ? entry.language : state.language,
      duration: fromArchive ? entry.duration : state.duration,
      revision: entry?.revision,
    };
    void change(entry ? "PUT" : "POST", payload, (result) => {
      if (!fromArchive || state.saved?.id === result.id) {
        state.saved = result;
        $("draft").value = result.body;
        $("draft-title").value=result.title;
      }
      notify("Transcript saved to your archive.");
    });
  }
  show(fromArchive ? "Edit transcript" : "Save transcript", content, [
    button("Save transcript", save, "primary"),
    button("Cancel", close),
  ]);
  title.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
  };
  title.focus();
  title.select();
}
$("save").onclick = () => saveForm(state.saved);
function view(entry) {
  const meta = node(
    "div",
    langs[entry.language] +
      " · " +
      formatTime(entry.duration) +
      " · " +
      new Date(entry.created).toLocaleDateString(),
    "meta",
  );
  show(
    entry.title,
    [meta, node("p", entry.body, "fulltext")],
    [
      button("Edit", () => saveForm(entry, true), "primary"),
      button("Copy", () => copy(entry.body)),
      button("TXT", () => exportTXT(entry.title,entry.body)),
      button("PDF", () => exportPDF(entry.title,entry.body,entry.language,entry.duration)),
      button("Delete", () => confirmDelete(entry), "textbtn danger"),
    ],
  );
}
function confirmDelete(entry) {
  const remove = () =>
    change("DELETE", { id: entry.id, revision: entry.revision }, () => {
      if (state.saved?.id === entry.id) {
        state.saved = null;
        state.pendingId = null;
      }
      notify("Transcript deleted.");
    });
  show(
    "Delete this transcript?",
    [
      node(
        "p",
        "“" + entry.title + "” will be permanently removed from your archive.",
      ),
    ],
    [
      button("Delete transcript", remove, "primary"),
      button("Keep transcript", () => view(entry)),
    ],
  );
}
$("guide").onclick = () => {
  const lines = [
    [
      "Record a take",
      "Choose Auto-detect for single-language or mixed-language speech in any languages supported by the selected engine. You can also select an individual language as an optional hint. Allow microphone access and wait until the recorder says Recording. Cloud demo recordings and uploads are limited to two minutes per take.",
    ],
    [
      "Review the words",
      "Gemini Live streams interim and final text. After stopping, Auto-detect checks the full audio again to preserve the spoken languages and their writing systems. The original live-engine result can be reviewed from this guide. Recognition can still make mistakes, particularly with mixed speech. Whisper is available as an offline alternative.",
    ],
    [
      "Save a take",
      "Edit the transcript and select Save transcript. This browser’s private archive stores text, language setting and duration. Cloud mode sends audio to Google; offline mode keeps audio on your device.",
    ],
    [
      "Try the engine",
      "Play sample uses prepared captions. Run model test sends a six-second English soundcheck through the actual speech model without microphone access.",
    ],
  ];
  const test = button("Run model test", () => begin("test"), "primary");
  test.disabled = state.mode !== "Standby";
  const animation = button(moving ? "Pause tape animation" : "Play tape animation", () => {
    toggleReels();
    animation.textContent = moving ? "Pause tape animation" : "Play tape animation";
  });
  const switchEngine=button(offlineMode?"Use Gemini Live":"Use offline Whisper",()=>{
    if(state.mode!=="Standby")return;
    offlineMode=!offlineMode;try{localStorage.setItem("spool-engine",offlineMode?"offline":"cloud");}catch{}
    configureEngine();close();notify(offlineMode?"Offline Whisper selected.":"Gemini Live selected.");
  });
  switchEngine.disabled=state.mode!=="Standby";
  const original=button("Review original transcript",()=>{
    const versions=state.originalTranscript;if(!versions)return;
    show("Original recognition",[node("p","Compare the original live-engine result with the audio-based revision. Either can contain errors."),node("h3","Original"),node("p",versions.raw),node("h3","Revised"),node("p",versions.refined)], [button("Use original",()=>{if(state.mode!=="Standby")return;if(!confirm("Replace the current draft with the original recognition?"))return;$("draft").value=versions.raw;updateEditor();close();}),button("Close",close)]);
  });
  original.disabled=state.mode!=="Standby"||!state.originalTranscript;
  show(
    "Studio guide",
    lines.flatMap(([h, p]) => [node("h3", h), node("p", p)]),
    [test, switchEngine, animation, original, button("Close", close)],
  );
};

const canvas = $("wave"),
  ctx = canvas.getContext("2d"),
  history = [];
function paint() {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(h * dpr)
  ) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#b8bc97";
  const n = Math.floor(w / 4);
  for (let i = 0; i < n; i++) {
    const height =
      state.mode === "Recording" || state.mode === "Playback"
        ? Math.max(2, (history[history.length - n + i] || 0) * h * 0.9)
        : 2 + Math.abs(Math.sin(i * 0.29) * Math.cos(i * 0.54)) * 2.6;
    ctx.fillRect(i * 4, (h - height) / 2, 2, height);
  }
}
function setLevel(v) {
  $("deck").style.setProperty("--level",Math.min(1,v));
  history.push(v);
  if (history.length > 260) history.shift();
  paint();
}
new ResizeObserver(paint).observe(canvas);
try {
  const draft = JSON.parse(sessionStorage.getItem("spool-draft"));
  if (draft) {
    $("draft").value = draft.body || "";
    $("draft-title").value=draft.title||draft.saved?.title||"";
    state.duration = draft.duration || 0;
    state.language = draft.language === "mix" ? "auto" : draft.language || "auto";
    state.isSample = !!draft.isSample;
    state.saved = draft.saved || null;
    $("language").value = [...$("language").options].some(o=>o.value===state.language)?state.language:"auto";
  }
} catch {}
window.addEventListener("pagehide", () => {
  state.take?.finish();
  state.clip?.pause();
  preserve();
});
updateEditor();
void loadArchive();


// Product information and footer links.
$("footer-year").textContent = new Date().getFullYear();
$("about-link").onclick = () => show("About Spool Studio", [
  node("p", "Spool Studio is a multilingual speech-to-text workspace for conversations, lectures, interviews and personal notes."),
  node("h3", "Powered by Gemini Live and Whisper"),
  node("p", "Gemini Live provides cloud speech recognition; the optional self-hosted Whisper model runs in your browser. Accuracy varies by language and recording conditions.")
], [button("Close", close)]);
$("privacy-link").onclick = () => show("Privacy", [
  node("h3", "Audio processing"),
  node("p", "Cloud mode sends microphone and uploaded audio to Google Gemini for processing. Auto-detect also sends audio through the application server to Google for a second pass; the server does not save the raw audio. Free-tier data may be used by Google to improve its products. Offline Whisper keeps raw audio on your device. Saving a transcript sends its text, title, language setting and duration to the application server."),
  node("h3", "Your archive"),
  node("p", "Your archive is associated with a browser session cookie, not an account. You can edit or delete saved transcripts in the library.")
], [button("Close", close)]);
$("help-link").onclick = () => $("guide").click();
