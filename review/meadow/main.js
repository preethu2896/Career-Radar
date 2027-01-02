import { editor } from "./parts";
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const btn = (id, text, c = "", disabled = false) =>
  '<button type=button data-a="' +
  id +
  '" class="' +
  c +
  '" ' +
  (disabled ? "disabled" : "") +
  ">" +
  text +
  "</button>";
const logo =
  '<img width=28 height=28 alt="" src=/story2/logo.png><span class=cr-navbar-wordmark>career<span>radar</span></span>';
const header =
  '<header class="sf-header cr-site-navbar product-navbar jobs-product-navbar"><a href="#jobs" class="auth-logo" aria-label="CareerRadar">' +
  logo +
  '</a><nav class=cr-market-tabs><a href="#jobs">Jobs</a><a href="#companies">Companies</a></nav><details class=product-account><summary><svg width=18 height=18 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=2><circle cx=12 cy=7 r=4 /><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/></svg>Profile ˅</summary><div class=product-account-panel>' +
  ["Profile", "Settings", "Subscription", "Pricing", "Sign out"]
    .map((x) => btn(x, x, "plain"))
    .join("") +
  "</div></details></header>";
const uploadIcon =
  '<svg width=32 height=32 fill=none stroke=currentColor stroke-width=1.6 viewBox="0 0 24 24"><path d="M12 16V3m-6 6 6-6 6 6M3 15v4q0 2 2 2h14q2 0 2-2v-4"/></svg>';
import * as engine from "./engine";
import { single, limits, validEntry, historyFor } from "./document";
import { renderProfile } from "./profile";
const q = new URLSearchParams(location.search),
  $ = (s) => document.querySelector(s),
  app = $("#app");
if (q.has("bench")) window.engine = engine;
const fields =
  "Name|Headline|Location|Phone|Email|Summary|Experience|Experience estimate|Internships|Education|Skills|Projects|Certifications|Achievements|Languages|Publications|Volunteering|Links|Target roles|Preferred locations|Work preferences".split(
    "|",
  );
let historyData = {},
  pdf = null,
  analysis = null,
  docVersion = 0,
  stopJobs,
  checking = false,
  disposed = false;
const preferencesKeys = fields.slice(-3);
let profile = q.has("profile"),
  stage = profile ? "profile" : "start",
  version = 1,
  base = 1,
  file,
  saved,
  consent = false,
  serial = 0,
  rows = [],
  draft = {},
  message = "",
  scene,
  dispose;
let data = profile
  ? {
      Name: ["Mira Shah"],
      Headline: ["Product designer"],
      Location: ["Pune, India"],
      Summary: [
        "I design accessible tools for teams working across languages.",
      ],
      Experience: ["Product Designer · Open Studio · 2021 – Present"],
      Education: ["Master of Design · School of Design"],
      Skills: ["Research", "Figma", "Prototyping"],
      Projects: ["Open Atlas · A multilingual wayfinding guide"],
      Languages: ["Hindi", "English"],
      "Target roles": ["Product designer"],
      "Work preferences": ["Hybrid"],
    }
  : {};
if (profile) saved = "career.pdf";
historyData = historyFor(data, {}, "confirmed", 0);
const mq = matchMedia(
  "(min-width:1100px) and (min-height:650px)" +
    (q.has("wide") ? "" : " and (pointer:fine)"),
);
async function sync() {
  if (profile || !mq.matches) {
    dispose?.();
    dispose = scene = null;
    return;
  }
  const mod = await import("./scene").catch(() => null);
  if (!mod) return;
  if (!disposed && !profile && mq.matches && !dispose) {
    scene = mod;
    dispose = mod.mount();
    mod.react(stage);
  }
}
mq.onchange = sync;
function clear() {
  serial++;
  engine.stop();
  file = null;
  consent = false;
  rows = [];
  draft = {};

  message = "";
  checking = false;
  analysis = null;
}
function erase() {
  disposed = true;
  mq.onchange = null;
  stopJobs?.();
  historyData = {};
  pdf = analysis = null;
  clear();
  data = {};
  saved = null;
  clearTimeout(toast);
  dispose?.();
  app.replaceChildren();
  $("#note").replaceChildren();
}
addEventListener("pagehide", erase);
addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
function go(next) {
  stage = next;
  render();
  scene?.react(stage);
  scrollTo(0, 0);
  $("h1")?.focus({ preventScroll: true });
}
let toast;
function error(text) {
  clearTimeout(toast);
  toast = setTimeout(() => {
    $("#note").textContent = "";
  }, 4200);
  let n = $("#note");
  n.textContent = text;
  n.focus();
}
const actions = (a, b) => "<div class=actions>" + a + b + "</div>";
const cancel = () =>
  btn("cancel", profile ? "Keep profile" : "Cancel", "plain");
function upload() {
  const name = file?.name;
  return (
    (profile ? "" : "<p>Upload your résumé to get started.</p>") +
    "<div class=drop>" +
    uploadIcon +
    "<strong>" +
    esc(name || "Drop your PDF here") +
    '</strong><p>PDF · Up to 5 MiB</p><input type=file accept=".pdf,application/pdf" hidden>' +
    btn("pick", name ? "Replace" : "Choose PDF", "outline") +
    (name ? btn("unpick", "Remove", "plain") : "") +
    "<div role=status class=status>" +
    (checking
      ? "Checking file…"
      : name
        ? pdf === file
          ? "Saved for this session"
          : "Ready to save"
        : "") +
    "</div></div>" +
    "<label class=check><input type=checkbox id=consent " +
    (consent ? "checked" : "") +
    ">I agree to private storage of my résumé.</label>" +
    actions(
      profile ? cancel() : "<span></span>",
      btn(
        "read",
        profile ? "Save résumé" : "Continue →",
        "",
        !name || checking || !consent,
      ),
    )
  );
}
async function selected(f) {
  if (!f) return;
  const id = ++serial;
  engine.stop();
  analysis = null;
  file = null;
  consent = false;
  checking = true;
  if (!profile) {
    message = "";
    pdf = null;
    saved = null;
  }
  render();
  let ok = false;
  try {
    ok = await engine.valid(f);
  } catch {}
  if (id !== serial) return;
  checking = false;
  if (ok) {
    file = f;
    scene?.react("selected");
  }
  render();
  if (!ok) error("Choose a valid PDF up to 5 MiB.");
  else $("#consent").focus({ preventScroll: true });
}
function populate() {
  if (!analysis) return;
  const incoming = {};
  for (const { k, v } of analysis.items || []) {
    if (!fields.slice(0, -3).includes(k) || !validEntry(k, v)) continue;
    const list = (incoming[k] ??= []);
    if (list.length < (single.includes(k) ? 1 : 50) && !list.includes(v))
      list.push(v);
    else if (!list.includes(v))
      message = "Some details exceeded profile limits. You can edit them here.";
  }
  for (const k of fields.slice(0, -3)) data[k] = incoming[k] || [];
  historyData = historyFor(data, historyData, "extracted", docVersion);
}
function read() {
  if (!file || checking || !consent) return;
  if (pdf === file && !profile) {
    go("direction");
    return;
  }
  pdf = file;
  saved = file.name;
  const id = ++serial;
  docVersion++;
  analysis = null;
  message = "";
  if (profile) {
    draft = structuredClone(data);
    base = version;
    go("processing");
  } else {
    go("direction");
    scene?.react("reading");
  }
  engine.extract(pdf).then((result) => {
    if (id !== serial) return;
    analysis = result;
    if (!result.items?.length)
      message = "No details found. You can add them in your profile.";
    else if (result.clipped)
      message = "Some details exceeded the reading limit.";
    if (stage === "processing") {
      rows = (result.items || [])
        .filter(
          (r) =>
            fields.includes(r.k) &&
            !data[r.k]?.includes(r.v) &&
            validEntry(r.k, r.v),
        )
        .map((r) => ({ ...r, use: false }));
      if (rows.length) go("compare");
      else {
        const text = message || "Your profile already matches this résumé.";
        clear();
        go("profile");
        error(text);
      }
    } else {
      if (!profile) {
        if (stage === "direction")
          scene?.react(result.items?.length ? "found" : "direction");
        return;
      }
      // A late result can fill an untouched profile but never replace an active edit.
      if (stage === "edit" || version !== base) {
        message = "Your profile changed. Current edits have been kept.";
        return;
      }
      populate();
      analysis = null;
      if (stage === "profile") render();
    }
  });
}
const groups = () =>
  fields
    .slice(0, -3)
    .map((k) => {
      let list = rows
        .map((r, i) =>
          r.k === k
            ? "<div class=choice><button type=button class=outline data-a=choose:" +
              i +
              " " +
              (r.use ? "aria-pressed=true" : "aria-pressed=false") +
              ">" +
              (r.use
                ? "Selected"
                : single.includes(k) && data[k]?.length
                  ? "Replace current"
                  : "Include") +
              " · " +
              (r.p === "manual"
                ? "Manual entry"
                : "Suggestion · " +
                  (Number.isInteger(r.p) ? "page " : "") +
                  esc(r.p)) +
              "</button>" +
              editor(k, r.v, i, esc) +
              btn("remove:" + i, "Discard", "plain") +
              "</div>"
            : "",
        )
        .join("");
      return (
        '<details class=block data-group="' +
        k +
        '"><summary>' +
        k +
        " <small>" +
        (list ? rows.filter((r) => r.k === k).length : "Add +") +
        "</small></summary>" +
        (data[k]?.length
          ? "<p>Current · " + esc(data[k].join(" · ")) + "</p>"
          : "") +
        list +
        btn("add:" + k, "Add " + k.toLowerCase(), "outline") +
        "</details>"
      );
    })
    .join("");
const preferences = () =>
  ["Target roles", "Preferred locations"]
    .map(
      (k, i) =>
        "<label>" +
        (i ? "Preferred locations" : "Preferred roles") +
        " · up to " +
        (i ? 50 : 3) +
        '<textarea data-pref="' +
        k +
        '" placeholder="Separate with commas">' +
        esc((draft[k] || []).join(", ")) +
        "</textarea></label>" +
        "",
    )
    .join("") +
  "<fieldset><legend>Work preferences</legend>" +
  ["On-site", "Hybrid", "Remote"]
    .map(
      (v) =>
        '<label class=check><input type=checkbox data-mode value="' +
        v +
        '" ' +
        (draft["Work preferences"]?.includes(v) ? "checked" : "") +
        ">" +
        v +
        "</label>",
    )
    .join("") +
  "</fieldset>";
function apply() {
  let updated = structuredClone(data),
    used = new Set();
  for (const { k, v, use } of rows) {
    if (!use || !fields.includes(k)) continue;
    if (single.includes(k) && used.has(k))
      throw Error("Choose one " + k + " entry.");
    used.add(k);
    updated[k] = single.includes(k)
      ? [v]
      : [...new Set([...(updated[k] || []), v])];
  }
  Object.assign(
    draft,
    Object.fromEntries(fields.slice(0, -3).map((k) => [k, updated[k] || []])),
  );
  validate();
}
function validate() {
  for (const [k, vs] of Object.entries(draft)) {
    if (single.includes(k) && vs.length > 1)
      throw Error("Keep one " + k + " entry.");
    if (vs.length > (limits[k] || 50))
      throw Error("Too many entries for " + k + ". Choose which to keep.");
    if (vs.some((v) => !validEntry(k, v)))
      throw Error(
        "Check " +
          k +
          " for blank, private or unsafe text, entries over 1200 characters (100 for names, roles and locations) or invalid HTTPS links.",
      );
  }
}
function save() {
  validate();
  if (base !== version)
    return error(
      "A newer profile exists. Cancel and reopen to compare before saving.",
    );
  if (!profile) {
    if (!saved || !pdf) return error("Save a PDF first.");
    for (const k of preferencesKeys) data[k] = draft[k] || [];
    if (analysis) {
      populate();
      analysis = null;
    }
    for (const k of preferencesKeys)
      historyData[k] = historyFor({ [k]: data[k] }, {}, "manual", docVersion)[
        k
      ];
    version++;
    base = version;
    return jobs();
  }
  historyData = historyFor(
    draft,
    historyData,
    stage === "compare" ? "confirmed" : "manual",
    docVersion,
  );
  data = structuredClone(draft);
  version++;
  clear();
  go("profile");
  error("Changes saved.");
}
async function jobs() {
  profile = true;
  sync();
  stopJobs?.();
  stage = "jobs";
  history.replaceState({}, "", "/story2/jobs/");
  app.innerHTML = header + "<div id=jobs></div>";
  scrollTo(0, 0);
  const { mount } = await import("./jobs.jsx");
  if (!disposed && stage === "jobs") stopJobs = mount($("#jobs"));
}
function showProfile() {
  stopJobs?.();
  stopJobs = null;
  profile = true;
  sync();
  history.replaceState({}, "", "/story2/?profile");
  go("profile");
}
function render() {
  $("#note").textContent = "";
  const step = stage === "direction" ? 2 : 1;
  const title =
    step === 1 ? "Let's get to know you." : "What are you looking for?";
  const content =
    stage === "start"
      ? upload()
      : stage === "direction"
        ? "<p>All preferences are optional.</p>" +
          preferences() +
          actions(btn("back", "Back", "plain"), btn("finish", "Explore jobs →"))
        : stage === "processing"
          ? "<p role=status>Reading résumé…</p>" + cancel()
          : stage === "compare"
            ? "<p>Keep your current details or choose changes below.</p>" +
              groups() +
              actions(cancel(), btn("apply", "Save changes"))
            : "";
  app.innerHTML = profile
    ? header +
      renderProfile({
        btn,
        data,
        draft,
        saved,
        esc,
        stage,
        fields,
        preferences,
        actions,
        content,
        message,
        title: stage === "processing" ? "Résumé saved." : "Compare details.",
      })
    : "<main class=onboard><div class=brand>" +
      logo +
      '</div><section><div class=step><i class=on></i><i class="' +
      (step === 2 ? "on" : "") +
      '"></i><span>' +
      step +
      " / 2</span></div><h1 tabindex=-1>" +
      title +
      "</h1>" +
      content +
      "</section></main>";
}
app.oninput = ({ target: t }) => {
  const d = t.dataset;
  if (t.id === "consent") {
    consent = t.checked;
    $("[data-a=read]").disabled = !consent || !file || checking;
  }

  if (d.part != null) {
    const entry = rows[d.part];
    entry.v = Array.from(
      t.closest(".choice").querySelectorAll("[data-part]"),
      (el) => el.value,
    ).join(entry.k === "Languages" ? ": " : " | ");
  }
  if (d.row != null) rows[d.row].v = t.value;
  if (d.edit) draft[d.edit][+d.i] = t.value;
  if (d.pref && !profile) scene?.react("choice");
  if (d.pref)
    draft[d.pref] = [
      ...new Set(
        t.value
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ];
  if (t.hasAttribute("data-mode")) {
    draft["Work preferences"] = [
      ...document.querySelectorAll("[data-mode]:checked"),
    ].map((n) => n.value);
    scene?.react("choice");
  }
};
app.onchange = (e) => {
  if (e.target.type === "file") selected(e.target.files[0]);
};
app.ondragover = (e) => e.preventDefault();
app.ondrop = (e) => {
  e.preventDefault();
  if (stage === "start") selected(e.dataTransfer.files[0]);
};
app.onclick = async (e) => {
  const a = e.target.closest("[data-a]")?.dataset.a;
  if (!a) {
    if (e.target.closest("a")) {
      e.preventDefault();
      if (e.target.closest("a").getAttribute("href") === "#jobs" && profile)
        return jobs();
      error("This page is unavailable.");
    }
    return;
  }
  const [cmd, k, i] = a.split(":");
  try {
    switch (cmd) {
      case "choose":
        rows[k].use = !rows[k].use;
        {
          const el = e.target.closest("button");
          el.setAttribute("aria-pressed", String(rows[k].use));
          el.textContent = rows[k].use ? "Selected · Undo" : "Include change";
        }
        return;
      case "pick":
        return $("input[type=file]").click();
      case "unpick":
        serial++;
        engine.stop();
        file = null;
        consent = false;
        checking = false;
        analysis = null;
        if (!profile) {
          saved = null;
          pdf = null;
        }
        render();
        $("[data-a=pick]").focus();
        return;
      case "read":
        return read();
      case "replace":
        analysis = null;
        clear();
        return go("start");
      case "cancel":
        clear();
        return go(profile ? "profile" : "start");
      case "add":
      case "remove":
      case "plus":
      case "minus": {
        let g = e.target.closest("details")?.dataset.group || k;
        if (cmd === "add") rows.push({ k, v: "", use: true, p: "manual" });
        if (cmd === "remove") rows.splice(+k, 1);
        if (cmd === "plus") (draft[k] ??= []).push("");
        if (cmd === "minus") draft[k].splice(+i, 1);
        render();
        const block = $('[data-group="' + g + '"]');
        block.open = true;
        (
          [...block.querySelectorAll("textarea")].pop() ||
          block.querySelector("summary")
        ).focus();
        return;
      }
      case "apply":
        apply();
        return save();
      case "back":
        return go("start");
      case "finish":
        return save();
      case "Profile":
        if (stage === "jobs" || stage === "profile") showProfile();
        return;
      case "edit":
        base = version;
        draft = structuredClone(data);
        return go("edit");
      case "delete":
        return go("confirm");
      case "yes":
        pdf = analysis = null;
        saved = null;
        clear();
        return go("profile");
      case "Sign out":
        erase();
        return location.replace("/story2/");
      default:
        error("This page is unavailable.");
    }
  } catch (err) {
    error(
      err instanceof TypeError
        ? "Could not complete that action. Try again."
        : err.message,
    );
  }
};
$("#note").tabIndex = -1;
if (q.has("bench"))
  window.inspectState = () => ({
    historyData,
    stage,
    version,
    pending: !!analysis,
  });
if (location.pathname.endsWith("/jobs/")) jobs();
else {
  render();
  sync();
}
