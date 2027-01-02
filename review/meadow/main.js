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
  '<img width=28 height=28 alt="" src=logo.png><span class=cr-navbar-wordmark>career<span>radar</span></span>';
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
import { safeLink, sensitive } from "./validation";
import { renderProfile } from "./profile";
const q = new URLSearchParams(location.search),
  $ = (s) => document.querySelector(s),
  app = $("#app");
if (q.has("bench")) window.engine = engine;
const fields =
  "Name|Headline|Location|Phone|Summary|Experience|Experience estimate|Internships|Education|Skills|Projects|Certifications|Achievements|Languages|Publications|Volunteering|Links|Target roles|Preferred locations|Work preferences".split(
    "|",
  );
const single = [
  "Name",
  "Headline",
  "Location",
  "Phone",
  "Summary",
  "Experience estimate",
];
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
  roles = [],
  failure = false,
  notice = "",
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
  if (!profile && mq.matches && !dispose) {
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
  roles = [];
  notice = message = "";
  failure = false;
}
function erase() {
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
  return (
    "<p>Upload your resume and we’ll help you organize your professional experience.</p><div class=drop>" +
    uploadIcon +
    "<strong>" +
    esc(file?.name || "Drop your PDF here") +
    '</strong><p>PDF only · Up to 5 MiB · Read up to 20 pages</p><input type=file accept=".pdf,application/pdf" hidden>' +
    btn("pick", file ? "Change file" : "Browse files", "outline") +
    btn("sample", "Use sample PDF", "plain") +
    "</div><label class=check><input type=checkbox id=consent " +
    (consent ? "checked" : "") +
    ">I agree to private storage of my resume.</label><small>Sample files only. Storage is simulated. Text is read on this device. If reading fails, you can add details manually once the PDF is saved.</small>" +
    actions(
      profile ? cancel() : btn("fail", "Test failure", "plain"),
      btn("read", failure ? "Retry" : "Save & read →", "", !consent || !file),
    )
  );
}
function selected(f) {
  if (!f) return;
  const retry = failure;
  clear();
  failure = retry;
  file = f;
  go("start");
}
async function read() {
  if (!file || !consent) return;
  let id = ++serial;
  try {
    if (!(await engine.valid(file))) throw Error();
  } catch {
    if (id === serial)
      error("Choose a PDF up to 5 MiB with a valid PDF header.");
    return;
  }
  if (id !== serial) return;
  if (failure) {
    failure = false;
    render();
    $("[data-a=read]").textContent = "Retry";
    return error(
      "Simulated save failed. Your previous PDF is unchanged. Try again.",
    );
  }
  saved = file.name;
  draft = structuredClone(data);
  base = version;
  go("reading");
  const result = await engine.extract(file);
  if (id !== serial) return;
  file = null;
  roles = result.roles || [];
  rows = (result.items || []).map((x) => ({ ...x, use: false }));
  message = result.clipped
    ? "Some information exceeded the review limits. Add missing details manually."
    : rows.length
      ? ""
      : "No suggestions. " +
        ({
          locked: "This PDF is protected.",
          pages: "More than 20 pages.",
          timeout: "Reading timed out.",
          empty: "No selectable text.",
          limit: "Document exceeds processing limits.",
        }[result.status] || "Could not read enough text.") +
        " Your simulated PDF save succeeded. Add information manually.";
  go(rows.length ? "review" : "manual");
}
const groups = () =>
  fields
    .slice(0, -3)
    .map((k) => {
      let list = rows
        .map((r, i) =>
          r.k === k
            ? "<div class=choice><label class=check><input type=checkbox data-use=" +
              i +
              " " +
              (r.use ? "checked" : "") +
              ">" +
              (single.includes(k) && data[k]?.length
                ? "Replace current"
                : "Include") +
              " · " +
              (r.p === "manual"
                ? "Manual entry"
                : "Suggestion · " +
                  (Number.isInteger(r.p) ? "page " : "") +
                  esc(r.p)) +
              "</label>" +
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
        k +
        " · up to " +
        (i ? 50 : 3) +
        '<textarea data-pref="' +
        k +
        '" placeholder="Separate with commas">' +
        esc((draft[k] || []).join(", ")) +
        "</textarea></label>" +
        (!i
          ? "<div class=options>" +
            roles
              .map((v, j) => btn("role:" + j, "+ " + esc(v), "outline"))
              .join("") +
            "</div>"
          : ""),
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
    if (
      vs.length >
      ({ "Target roles": 3, "Work preferences": 3, Skills: 50 }[k] || 50)
    )
      throw Error("Too many entries for " + k + ". Choose which to keep.");
    if (
      vs.some(
        (v) =>
          !v.trim() ||
          v.length >
            (["Name", "Target roles", "Preferred locations"].includes(k)
              ? 100
              : 1200) ||
          sensitive.test(v) ||
          (k === "Links" && !safeLink(v)),
      )
    )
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
  if (!profile && !saved) return error("Save a PDF first.");
  data = structuredClone(draft);
  version++;
  clear();
  go(profile ? "profile" : "done");
  error("Saved in this preview only.");
}
function render() {
  $("#note").textContent = "";
  const step =
    ["start", "reading", "review", "direction", "done"].indexOf(
      stage === "manual" ? "review" : stage,
    ) + 1;
  const title = [
    "Pack your essentials.",
    "Discover your experience.",
    "Review your story.",
    "Find your direction.",
    "Your journey begins.",
  ][step - 1];
  const content =
    step === 1
      ? upload()
      : step === 2
        ? "<p>PDF saved in simulation. Reading locally…</p>" + cancel()
        : step === 3
          ? "<p>Choose what to include. Edit suggestions or add your own. Unselected details stay out of your profile.</p><small>Up to 50 skills. Dates and grouped history are text for review. " +
            esc(message) +
            "</small>" +
            rows
              .filter((r) => r.k === "Email")
              .map(
                (r) =>
                  "<p>Resume email · " + esc(r.v) + " (reference only)</p>",
              )
              .join("") +
            groups() +
            actions(
              profile ? cancel() : btn("again", "Back", "plain"),
              btn("apply", profile ? "Save selected" : "Continue →"),
            )
          : step === 4
            ? "<p>Optional · Tell us what you’d like next.</p>" +
              preferences() +
              actions(
                btn("back", "Back", "plain"),
                btn("finish", "Finish setup →"),
              )
            : step === 5
              ? "<p>Your profile is ready in this simulation.</p><div class=options>" +
                btn("Jobs", "Explore jobs") +
                btn("Companies", "Explore companies", "outline") +
                btn("Profile", "View profile", "plain") +
                "</div>"
              : "";
  const demo =
    "<aside class=demo>Preview · Synthetic files only · Nothing uploaded<br>" +
    btn("reset", "Reset demo", "plain") +
    (stage === "edit" || step === 3 || step === 4
      ? btn("conflict", "Simulate conflict", "plain")
      : "") +
    "</aside>";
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
        title,
      }) +
      demo
    : "<main class=onboard><div class=brand>" +
      logo +
      "</div><section><div class=step>" +
      [1, 2, 3, 4, 5]
        .map((n) => '<i class="' + (n <= step ? "on" : "") + '"></i>')
        .join("") +
      "<span>" +
      step +
      " / 5</span></div><h1 tabindex=-1>" +
      title +
      "</h1>" +
      content +
      "</section>" +
      demo +
      "</main>";
}
app.oninput = ({ target: t }) => {
  let d = t.dataset;
  if (t.id === "consent") {
    consent = t.checked;
    $("[data-a=read]").disabled = !consent || !file;
  }
  if (d.use != null) rows[d.use].use = t.checked;
  if (d.part != null) {
    const entry = rows[d.part];
    entry.v = Array.from(
      t.closest(".choice").querySelectorAll("[data-part]"),
      (el) => el.value,
    ).join(entry.k === "Languages" ? ": " : " | ");
  }
  if (d.row != null) rows[d.row].v = t.value;
  if (d.edit) draft[d.edit][+d.i] = t.value;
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
      error("Navigation stays inside this preview.");
    }
    return;
  }
  const [cmd, k, i] = a.split(":");
  try {
    switch (cmd) {
      case "pick":
        return $("input[type=file]").click();
      case "sample": {
        const id = ++serial,
          name = profile ? "engineering.pdf" : "career.pdf",
          b = await (await fetch("./pdf/" + name)).blob();
        if (id === serial)
          selected(new File([b], name, { type: "application/pdf" }));
        return;
      }
      case "fail":
        failure = true;
        return error("Next simulated save will fail once.");
      case "read":
        return read();
      case "again":
      case "replace":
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
        return profile ? save() : go("direction");
      case "role": {
        let t = $("[data-pref]");
        t.value = [
          ...new Set([...(draft["Target roles"] || []), roles[k]]),
        ].join(", ");
        return t.dispatchEvent(new Event("input", { bubbles: true }));
      }
      case "back":
        return go(rows.length ? "review" : "manual");
      case "finish":
        return save();
      case "Profile":
        clear();
        profile = true;
        sync();
        return go("profile");
      case "edit":
        base = version;
        draft = structuredClone(data);
        return go("edit");
      case "delete":
        return go("confirm");
      case "yes":
        saved = null;
        clear();
        return go("profile");
      case "conflict":
        version++;
        data.Summary = ["A newer simulated edit."];
        return error("Another session changed the summary.");
      case "reset":
      case "Sign out":
        erase();
        return location.reload();
      default:
        error("Navigation stays inside this preview.");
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
render();
sync();
