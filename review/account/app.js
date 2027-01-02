const $ = (q) => document.querySelector(q),
  app = $("#app"),
  params = new URLSearchParams(location.search);
let page = params.get("s") || "welcome",
  glide = !params.has("plain"),
  profile = {
    first: "Mira",
    last: "Shah",
    roles: ["Product designer", "UX designer"],
    cities: ["Bengaluru", "Pune"],
    modes: ["Hybrid", "Remote"],
  },
  draft = structuredClone(profile),
  pdf = { name: "Design résumé.pdf", size: 245760 },
  file,
  consent = false,
  saved,
  timer;
const on = [
  "welcome",
  "resume",
  "upload",
  "invalid",
  "uploadfail",
  "large",
  "ready",
  "done",
  "complete",
].includes(page);
if (on) {
  draft.roles = [];
  draft.cities = [];
}
if (
  [
    "welcome",
    "resume",
    "upload",
    "invalid",
    "large",
    "uploadfail",
    "incomplete",
    "none",
  ].includes(page)
)
  pdf = null;
if (page === "validation") draft.roles.push("Design engineer");
if (page === "incomplete")
  profile = { first: "Mira", last: "", roles: [], cities: [], modes: [] };
if (["upload", "uploadfail", "ready"].includes(page)) consent = true;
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
const example = () =>
  new File(["%PDF-1.4\n% controlled fixture\n%%EOF"], "Portfolio.pdf", {
    type: "application/pdf",
  });
function chips(key) {
  let role = key === "roles",
    limit = role ? 3 : 50,
    list = role
      ? [
          "Product designer",
          "UX designer",
          "Design engineer",
          "Software engineer",
        ]
      : ["Pune", "Bengaluru", "Mumbai", "Delhi"];
  return (
    '<label for="' +
    key +
    '">' +
    (role ? "Target roles" : "Preferred locations") +
    ' · optional</label><div class=pair><input autocomplete=off maxlength=100 list="' +
    key +
    'list" id="' +
    key +
    '" placeholder="Search or add a ' +
    (role ? "role" : "location") +
    '"><datalist id="' +
    key +
    'list">' +
    list.map((x) => "<option>" + x + "</option>").join("") +
    "</datalist>" +
    btn(key, "Add", "outline", draft[key].length >= limit) +
    "</div><div class=chips>" +
    draft[key].map((x, i) => btn(key + i, esc(x) + " ×")).join("") +
    "</div>"
  );
}
function resume(welcome) {
  let busy = ["upload", "replacing"].includes(page),
    err = {
      invalid: "Choose a valid PDF document.",
      large: "Choose a PDF no larger than 5 MB.",
      uploadfail: "Upload failed. Your file hasn’t been saved.",
      replacefail: "Replacement failed. Your previous PDF is still saved.",
      unavailable: "We couldn’t load your résumé.",
    }[page];
  let summary = pdf
    ? "<div class=file><span class=pdf>PDF</span><div><strong>" +
      esc(pdf.name) +
      "</strong><br><small>" +
      Math.ceil(pdf.size / 1024) +
      " KB · " +
      (pdf.updated ? "Updated just now" : "Updated 12 Jun 2026") +
      "</small></div></div>"
    : "";
  let choose =
    '<input type=file hidden id=picker accept="application/pdf,.pdf" aria-label="Choose a PDF">';
  let info =
    "<h2>Résumé" +
    (welcome ? " <em>· required</em>" : "") +
    "</h2><p>Stored privately. Never shared automatically with employers or assistants.</p>";
  if (page === "unavailable")
    return info + "<p role=alert>" + err + "</p>" + btn("profile", "Retry");
  if (page === "remove")
    return (
      info +
      summary +
      "<h3>Remove this résumé?</h3><p>This will delete the saved PDF from your profile.</p><div class=row>" +
      btn("profile", "Cancel", "outline") +
      btn("delete", "Remove") +
      "</div>"
    );
  if (busy)
    return (
      info +
      summary +
      "<p role=status>" +
      (pdf ? "Replacing résumé…" : "Uploading PDF…") +
      '</p><progress class=progress aria-label="Upload pending"></progress>'
    );
  if (err)
    return (
      info +
      summary +
      "<p role=alert>" +
      err +
      "</p>" +
      (["invalid", "large"].includes(page) ? "" : btn("retry", "Retry")) +
      " " +
      btn("clear", "Choose another", "plain")
    );
  if (pdf)
    return (
      info +
      summary +
      choose +
      (page === "ready" || saved === "file"
        ? "<p class=success role=status>Résumé saved.</p>"
        : "") +
      '<div class="chips">' +
      btn("replace", "Replace", "outline") +
      (welcome
        ? ""
        : btn("download", "Download", "outline") +
          btn("remove", "Remove", "plain danger")) +
      "</div>"
    );
  return (
    info +
    choose +
    (welcome
      ? "<label class=check><input id=consent type=checkbox " +
        (consent ? "checked" : "") +
        ">Allow private PDF storage</label>"
      : "") +
    "<div class=drop>" +
    uploadIcon +
    "<h3>" +
    (welcome ? "Add your résumé" : "No résumé uploaded") +
    "</h3><p>PDF only · Up to 5 MB</p>" +
    btn("browse", "Browse files", "outline", welcome && !consent) +
    "<br><small>Or drop a PDF here</small></div>"
  );
}
function onboarding() {
  let start = page === "welcome",
    end = ["done", "complete"].includes(page);
  let title = start
    ? "Welcome to <em>CareerRadar.</em>"
    : end
      ? "You’re <em>all set.</em>"
      : "Bring your <em>résumé.</em>";
  let content = start
    ? "<h2>Job preferences</h2><p>Choose up to three roles. You can still browse every job.</p>" +
      chips("roles") +
      chips("cities") +
      "<div class=actions><small>1 of 2</small>" +
      btn("resume", "Continue →") +
      "</div>"
    : end
      ? "<h2>Setup complete</h2><p>You can update your preferences and résumé anytime in Profile.</p>" +
        btn("jobs", "Explore jobs →") +
        btn("companies", "Companies", "plain")
      : resume(true) +
        "<div class=actions>" +
        btn("welcome", "← Back", "plain") +
        btn("done", "Finish setup →", "", !pdf || page === "replacing") +
        "</div>";
  return (
    "<header><div class=brand>" +
    logo +
    '</div><div class=step><i class=on></i><i class="' +
    (start ? "" : "on") +
    '"></i><span>' +
    (end ? "Complete" : start ? "Step 1 of 2" : "Step 2 of 2") +
    "</span></div></header><main><aside><h1>" +
    title +
    "</h1><p>" +
    (start
      ? "Tell us what you’re looking for, then add your résumé."
      : end
        ? "Start with a role or explore the companies behind it."
        : "One private PDF is all you need to finish setup.") +
    "</p>" +
    (glide && matchMedia("(min-width:851px)").matches
      ? '<img class=glide alt="" width=190 src=mGlide.webp>'
      : "") +
    "</aside><section class=paper>" +
    content +
    "</section></main>"
  );
}
function account() {
  if (["loading", "network"].includes(page))
    return (
      header +
      "<div class=wrap><h1>Your profile</h1>" +
      (page === "loading"
        ? "<p role=status>Loading profile…</p><progress aria-label=Loading></progress>"
        : "<p role=alert>We couldn’t load your profile. Check your connection.</p>" +
          btn("profile", "Retry")) +
      "</div>"
    );
  let edit = ["edit", "saving", "validation", "savefail", "discard"].includes(
      page,
    ),
    p = profile;
  const field = (k, t) =>
    '<label for="' +
    k +
    '">' +
    t +
    ' · optional</label><input id="' +
    k +
    '" maxlength=100 autocomplete="' +
    (k === "first" ? "given" : "family") +
    '-name" value="' +
    esc(draft[k]) +
    '">';
  const detail = (label, value) =>
    "<dt>" + label + "</dt><dd>" + esc(value || "Not set") + "</dd>";
  let body = edit
    ? "<fieldset " +
      (page === "saving" ? "disabled" : "") +
      "><h2>Personal details</h2>" +
      field("first", "First name") +
      field("last", "Last name") +
      "<p>Sign-in email · mira@example.invalid</p><h2>Job preferences</h2>" +
      chips("roles") +
      chips("cities") +
      "<fieldset><legend>Work preference · optional</legend><div class=chips>" +
      ["On-site", "Hybrid", "Remote"]
        .map(
          (x) =>
            '<label class=check><input type=checkbox name=work value="' +
            x +
            '" ' +
            (draft.modes.includes(x) ? "checked" : "") +
            ">" +
            x +
            "</label>",
        )
        .join("") +
      "</div></fieldset>" +
      ({
        validation:
          "<p role=alert>Choose up to three target roles. Remove one before adding another.</p>",
        savefail: "<p role=alert>Changes weren’t saved. Try again.</p>",
        discard: "<p role=alert>Discard unsaved changes?</p>",
      }[page] || "") +
      "<div class=actions>" +
      (page === "discard"
        ? btn("edit", "Keep editing", "outline") + btn("profile", "Discard")
        : btn("cancel", "Cancel", "outline") +
          btn(
            "save",
            page === "saving"
              ? "Saving…"
              : page === "savefail"
                ? "Retry"
                : "Save changes",
          )) +
      "</div></fieldset>"
    : "<div class=row><h2>Personal details</h2>" +
      btn("change", "Edit profile", "outline") +
      "</div><dl>" +
      detail("Sign-in email", "mira@example.invalid") +
      detail("First name", p.first) +
      detail("Last name", p.last) +
      "</dl></article><article><h2>Job preferences</h2><dl>" +
      detail("Target roles", p.roles.join(" · ")) +
      detail("Preferred locations", p.cities.join(" · ")) +
      detail("Work preference", p.modes.join(" · ")) +
      "</dl>";
  return (
    header +
    "<div class=wrap><small>YOUR PROFILE</small><div class=heading><span class=initials>" +
    esc((p.first[0] || "M") + (p.last[0] || "")) +
    "</span><div><h1>" +
    esc([p.first, p.last].join(" ").trim() || "Your profile") +
    "</h1></div></div>" +
    (page === "incomplete" ? btn("setup", "Finish setup →") : "") +
    (saved === "profile" ? "<p role=status>Changes saved.</p>" : "") +
    "<div class=profile><div><article>" +
    body +
    "</article></div><section class=paper id=cv>" +
    (edit
      ? "<h2>Résumé</h2><p>Finish editing your profile to manage your saved PDF.</p>"
      : resume(false)) +
    "</section></div></div>"
  );
}
const isSetup = () =>
  [
    "welcome",
    "resume",
    "upload",
    "invalid",
    "uploadfail",
    "large",
    "ready",
    "done",
    "complete",
  ].includes(page) && on;
function note(t) {
  $("#note").textContent = t;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#note").textContent = ""), 3000);
}
function show(s, top = true) {
  page = s;
  app.innerHTML =
    (isSetup() ? onboarding() : account()) +
    '<footer><strong>Design preview · simulated data</strong><br>Use sample PDFs only. No uploads or account changes.<br><a href="./">All review states</a> ' +
    (isSetup()
      ? matchMedia("(min-width:851px)").matches
        ? btn("glide", glide ? "Without Glide" : "With Glide", "plain")
        : ""
      : "") +
    (["resume", "none", "profile", "ready"].includes(page)
      ? btn("sample", "Use sample PDF", "plain")
      : "") +
    "</footer>";
  if (top) {
    scrollTo(0, 0);
    let h = $("h1");
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }
  if ($("#picker")) $("#picker").onchange = (e) => upload(e.target.files[0]);
  if ($(".drop")) {
    $(".drop").ondragover = (e) => e.preventDefault();
    $(".drop").ondrop = (e) => {
      e.preventDefault();
      upload(e.dataTransfer.files[0]);
    };
  }
}
function manage(s) {
  show(s, false);
  $("#cv")?.scrollIntoView({ block: "nearest" });
}
async function upload(f) {
  if (!f || ["upload", "replacing", "saving"].includes(page)) return;
  if (isSetup() && !consent && !pdf)
    return note("Allow private PDF storage first.");
  file = f;
  if (f.size > 5242880) return manage("large");
  if (
    !/\.pdf$/i.test(f.name) ||
    !["application/pdf", "", "application/octet-stream"].includes(f.type) ||
    (await f.slice(0, 5).text()) !== "%PDF-"
  )
    return manage("invalid");
  const step = pdf ? "replacing" : "upload",
    setup = isSetup();
  manage(step);
  setTimeout(() => {
    if (page !== step) return;
    pdf = { name: f.name, size: f.size, updated: true };
    file = null;
    saved = "file";
    manage(setup ? "ready" : "profile");
  }, 1450);
}
app.oninput = (e) => {
  let n = e.target;
  if (n.id === "consent") {
    consent = n.checked;
    $("[data-a=browse]").disabled = !consent;
  }
  if (["first", "last"].includes(n.id)) draft[n.id] = n.value;
  if (n.name === "work")
    draft.modes = [...document.querySelectorAll("[name=work]:checked")].map(
      (x) => x.value,
    );
};
app.onkeydown = (e) => {
  if (e.key === "Enter" && ["roles", "cities"].includes(e.target.id))
    $("[data-a=" + e.target.id + "]").click();
  if (e.key === "Escape" && $("details")) {
    $("details").open = false;
    $("summary").focus();
  }
};
app.onclick = (e) => {
  let b = e.target.closest("button,a");
  if (!b) return;
  e.preventDefault();
  let k = b.dataset.a || b.hash.slice(1);
  if (k === "") return (location.href = "./");
  if ($("details")) $("details").open = false;
  if (
    [
      "jobs",
      "companies",
      "Settings",
      "Subscription",
      "Pricing",
      "Sign out",
    ].includes(k)
  )
    return note("Preview only · " + k + " is outside this flow.");
  for (let key of ["roles", "cities"])
    if (k.startsWith(key)) {
      let i = k.slice(key.length),
        v = $("#" + key).value.trim();
      if (i) draft[key].splice(+i, 1);
      else if (
        !v ||
        draft[key].some((x) => x.toLowerCase() === v.toLowerCase())
      )
        return note(
          "Enter a new " + (key === "roles" ? "role" : "location") + ".",
        );
      else draft[key].push(v);
      show(page, false);
      $("#" + key).focus();
      return;
    }
  if (
    k === "resume" &&
    page === "welcome" &&
    ($("#roles").value.trim() || $("#cities").value.trim())
  )
    return note("Add or clear the pending entry first.");
  if (k === "glide") {
    glide = !glide;
    return show(page);
  }
  if (k === "sample") return upload(example());
  if (["browse", "replace"].includes(k)) return $("#picker").click();
  if (k === "retry") return upload(file || example());
  if (k === "download")
    return note("Preview only · no private file is downloaded.");
  if (k === "clear") return manage(on ? "resume" : "profile");
  if (k === "remove") return manage(k);
  if (k === "delete") {
    pdf = null;
    return manage("none");
  }
  if (k === "change") {
    draft = structuredClone(profile);
    saved = null;
    return show("edit");
  }
  if (k === "cancel")
    return show(
      JSON.stringify(draft) === JSON.stringify(profile) ? "profile" : "discard",
    );
  if (k === "save") {
    for (let key of ["roles", "cities"])
      if ($("#" + key).value.trim())
        return note("Add or clear the pending entry first.");
    show("saving", false);
    return setTimeout(() => {
      if (page === "saving") {
        profile = structuredClone(draft);
        saved = "profile";
        show("profile");
      }
    }, 1100);
  }
  if (k === "setup") return (location.href = "app.html?s=welcome");
  if (k === "Profile")
    return show(
      ["edit", "savefail", "validation"].includes(page) ? "discard" : "profile",
    );
  show(k);
};
show(page, false);
if (params.has("cv")) $("#cv")?.scrollIntoView();
performance.mark("form-ready");

document.addEventListener("click", (e) => {
  if ($("details") && !e.target.closest("details")) $("details").open = false;
});
