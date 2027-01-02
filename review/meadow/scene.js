const root = document.querySelector("#stage");
let speech,
  timer,
  visible = true,
  phase,
  actors;
const reduced = matchMedia("(prefers-reduced-motion:reduce)");
const can = () => visible && !document.hidden && !reduced.matches;
function hush() {
  clearTimeout(timer);
  root.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  if (speech) speech.hidden = true;
}
function tell(i, t, ms = 3200) {
  if (!can() || !actors) return;
  speech.textContent = t;
  speech.className = "talk who" + i;
  speech.hidden = false;
  actors[i].animate(
    { rotate: ["0deg", i === 2 ? "6deg" : "-3deg", "0deg"] },
    550,
  );
  timer = setTimeout(() => (speech.hidden = true), ms);
}
function travel(i, path, time, delay = 0) {
  const opts = {
    duration: time,
    delay,
    fill: "backwards",
    easing: "cubic-bezier(.22,.38,.4,1)",
  };
  actors[i].animate({ transform: path }, opts);
  if (i < 2)
    actors[i].querySelector("img").animate(
      [0, -3, 0, 3, 0, -3, 0, 3, 0, -2, 0, 1, 0].map((r, j) => ({
        transform:
          "translateY(" + (j % 2 ? -5 : 0) + "px) rotate(" + r + "deg)",
      })),
      opts,
    );
}
export function react(next) {
  if (!actors || phase === next) return;
  phase = next;
  hush();
  if (!can()) return;
  if (next === "start") {
    travel(0, ["translateX(-30vw)", "none"], 1900);
    travel(1, ["translateX(32vw)", "none"], 2100, 200);
    travel(
      2,
      [
        "translate(35vw,-16vh) rotate(-16deg)",
        "translate(7vw,-8vh) rotate(9deg)",
        "none",
      ],
      2450,
      540,
    );
    timer = setTimeout(
      () => tell(0, "Let’s pack for your next adventure."),
      2050,
    );
  } else if (next === "reading") tell(1, "Let’s organize your experience.");
  else if (next === "review")
    tell(1, "Let’s make sure everything looks right.");
  else if (next === "manual") tell(1, "You can add your details by hand.");
  else if (next === "direction") tell(2, "Where would you like to go next?");
  else if (next === "choice")
    travel(2, ["none", "translate(-2vw,-3vh) rotate(-8deg)", "none"], 850);
  else if (next === "done") {
    travel(0, ["none", "translateX(1vw) scale(.94)", "none"], 1800);
    travel(1, ["none", "translateX(-1vw) scale(.94)", "none"], 1800, 350);
    travel(
      2,
      ["none", "translate(4vw,-7vh) rotate(-12deg)", "none"],
      2100,
      600,
    );
    tell(0, "Essentials packed!");
    clearTimeout(timer);
    timer = setTimeout(() => {
      tell(1, "You’re ready for what’s next.");
      clearTimeout(timer);
      timer = setTimeout(() => tell(2, "Let’s explore!", 1600), 1500);
    }, 1400);
  }
}
export function mount() {
  root.innerHTML =
    ["Stack", "Mark", "Glide"]
      .map(
        (x, i) =>
          '<div class="actor who' +
          i +
          '"><img alt="" src="./m' +
          x +
          '.webp"></div>',
      )
      .join("") + "<span hidden></span>";
  actors = root.querySelectorAll(".actor");
  speech = root.querySelector("span");
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (!visible) hush();
  });
  io.observe(document.querySelector("#app"));
  const ctrl = new AbortController();
  for (const [target, event] of [
    [document, "visibilitychange"],
    [reduced, "change"],
    [window, "pagehide"],
  ])
    target.addEventListener(event, hush, { signal: ctrl.signal });
  return () => {
    hush();
    ctrl.abort();
    io.disconnect();
    root.replaceChildren();
    actors = null;
    phase = null;
  };
}
