export function renderProfile({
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
}) {
  const back = btn("cancel", "Cancel", "plain");
  const sheet = (heading, body) =>
    "<main class=onboard><section><span class=app-tag>Private resume · simulation</span><h1 tabindex=-1>" +
    heading +
    "</h1>" +
    body +
    "</section></main>";
  if (stage === "confirm")
    return sheet(
      "Remove this PDF?",
      "<p>Removing this resume deletes the saved PDF. Information you have confirmed in your profile will remain.</p>" +
        actions(back, btn("yes", "Remove PDF")),
    );
  if (content)
    return sheet(stage === "start" ? "Choose your resume." : title, content);
  const edit = stage === "edit";
  const sections = edit
    ? fields
        .slice(0, -3)
        .map((k) => {
          const vs = draft[k] || [];
          return (
            '<details class=block data-group="' +
            k +
            '" ' +
            (k === "Headline" ? "open" : "") +
            "><summary>" +
            k +
            " <small>" +
            vs.length +
            "</small></summary>" +
            vs
              .map(
                (v, i) =>
                  "<label>Entry " +
                  (i + 1) +
                  '<textarea data-edit="' +
                  k +
                  '" data-i=' +
                  i +
                  ">" +
                  esc(v) +
                  "</textarea></label>" +
                  btn("minus:" + k + ":" + i, "Remove entry", "plain danger"),
              )
              .join("") +
            btn("plus:" + k, "Add entry", "outline") +
            "</details>"
          );
        })
        .join("") +
      preferences() +
      actions(back, btn("finish", "Save changes"))
    : fields
        .slice(2)
        .filter((k) => data[k]?.length)
        .map(
          (k) =>
            "<article><h2>" +
            k +
            "</h2>" +
            (k === "Skills"
              ? "<div class=chips>" +
                data[k]
                  .map((v) => "<span class=badge>" + esc(v) + "</span>")
                  .join("") +
                "</div>"
              : data[k]
                  .map((v) => "<div class=values>" + esc(v) + "</div>")
                  .join("")) +
            "</article>",
        )
        .join("") || "<p>Add details to start your professional profile.</p>";
  return (
    '<main class=wrap><div class=row><div class="heading row"><span class=initials>MS</span><div><span class=app-tag>Professional profile · Preview</span><h1 tabindex=-1>' +
    (edit ? "Edit your story." : esc(data.Name?.[0] || "Mira Shah")) +
    "</h1>" +
    esc(data.Headline?.[0] || "") +
    "</div></div>" +
    (edit ? back : btn("edit", "Edit profile")) +
    "</div><div class=profile><div>" +
    sections +
    "</div><section class=paper><h2>Private resume</h2>" +
    (saved
      ? "<div class=file><span class=pdf>PDF</span><div>" +
        esc(saved) +
        "</div></div><p>Replacing your PDF won’t change your profile unless you approve new information.</p>"
      : "<p>No PDF saved.</p>") +
    (edit
      ? "Finish editing to change your PDF."
      : btn("replace", saved ? "Replace resume" : "Choose PDF") +
        (saved ? btn("delete", "Remove PDF", "plain danger") : "")) +
    "<hr><small>Account · Mira Shah<br>Sign-in details stay unchanged.<br>Simulated saves last until refresh.</small></section></div></main>"
  );
}
