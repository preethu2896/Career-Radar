import "./meadow.css";
const widths = { Stack: 766, Mark: 586, Glide: 760 },
  eyes = {
    Glide: [
      [323, 245, 55, 355, 221],
      [405, 215, 48, 430, 195],
    ],
    Mark: [
      [198, 258, 46, 219, 236],
      [324, 226, 44, 343, 204],
    ],
    Stack: [
      [400, 285, 51, 427, 278],
      [497, 264, 49, 524, 254],
    ],
  };

type Character = keyof typeof widths;
function paint(
  canvas: HTMLCanvasElement,
  name: Character,
  images: Record<string, HTMLImageElement>,
  gx: number,
  gy: number,
  lid: number,
  swing: number,
) {
  const W = widths[name],
    c = canvas.getContext("2d")!;
  c.setTransform(canvas.width / W, 0, 0, canvas.height / 724, 0, 0);
  c.clearRect(0, 0, W, 724);
  c.save();
  c.translate(0, 0);
  if (name === "Mark") {
    c.drawImage(images.tassel!, swing, -1, W, 724);
    c.drawImage(images.book!, 0, 0, W, 724);
  } else c.drawImage(images[name]!, 0, 0, W, 724);
  for (const [x, y, r, px, py] of eyes[name].slice().reverse()) {
    c.save();
    c.translate(x!, y!);
    c.beginPath();
    c.ellipse(0, 0, r!, r! * 0.985, 0, 0, Math.PI * 2);
    c.clip();
    const g = c.createRadialGradient(
      -0.36 * r!,
      -0.54 * r!,
      0,
      0,
      0,
      r! * 1.08,
    );
    ["#fffef5", "#fff4de", "#f0d4a7", "#ac743d"].forEach((v, k) =>
      g.addColorStop([0, 0.46, 0.81, 1][k]!, v),
    );
    c.fillStyle = g;
    c.fillRect(-r!, -r!, 2 * r!, 2 * r!);
    c.save();
    c.translate(r! * (0.07 + gx * 0.43), r! * (-0.1 + gy * 0.39));
    c.rotate(-0.4);
    c.beginPath();
    c.ellipse(0, 0, r! * 0.403, r! * 0.468, 0, 0, Math.PI * 2);
    c.clip();
    c.rotate(0.4);
    const s = name === "Stack" ? 25 : name === "Glide" ? 22 : 20,
      factor = images[name === "Mark" ? "book" : name]!.naturalHeight / 724;
    c.drawImage(
      images[name === "Mark" ? "book" : name]!,
      (px! - s) * factor,
      (py! - s) * factor,
      s * 2 * factor,
      s * 2 * factor,
      -r! * 0.51,
      -r! * 0.51,
      1.02 * r!,
      1.02 * r!,
    );
    c.restore();
    if (lid > 0) {
      const m = r! * (1 - lid),
        shade = c.createLinearGradient(0, -r!, 0, r!);
      shade.addColorStop(0, "#f2d9aa");
      shade.addColorStop(0.5, "#d1a477");
      shade.addColorStop(1, "#985a27");
      c.fillStyle = shade;
      c.strokeStyle = "#482e1a";
      c.lineWidth = 4;
      for (const j of [-1, 1]) {
        c.beginPath();
        c.moveTo(-r!, j * m + 6);
        c.quadraticCurveTo(0, j * m - 12, r!, j * m + 6);
        c.lineTo(r!, j * r! * 2);
        c.lineTo(-r!, j * r! * 2);
        c.fill();
        if (j === -1) c.stroke();
      }
    }
    c.restore();
  }
  c.restore();
}
type Line = [number, string];
const lines: Record<string, Line[]> = {
  signin: [
    [0, "Hey, welcome back!"],
    [1, "Ready to explore?"],
    [2, "Let’s see what’s out there!"],
  ],
  signup: [
    [0, "Oh, someone’s here!"],
    [1, "Welcome to CareerRadar."],
    [2, "A new adventure awaits!"],
  ],
  email: [[1, "Let’s get you connected."]],
  name: [[0, "What should we call you?"]],
  verification: [
    [1, "One last little step."],
    [0, "You’ve got this!"],
  ],
  recovery: [
    [0, "Forgot your password?"],
    [1, "Let’s get you back on track."],
  ],
  reset: [[1, "A fresh start."]],
  pending: [
    [0, "One moment…"],
    [1, "Let’s give it a second."],
  ],
  error: [
    [1, "Take your time."],
    [0, "We’re here with you."],
  ],
  created: [
    [0, "You’re in!"],
    [1, "Welcome to CareerRadar."],
    [2, "Your adventure starts here!"],
  ],
  success: [
    [0, "You’re in!"],
    [1, "Welcome back."],
    [2, "Ready for takeoff!"],
  ],
  closed: [
    [0, "Oops! Eyes closed."],
    [2, "Not looking. Promise!"],
  ],
  open: [
    [2, "Can we look now?"],
    [1, "All clear."],
  ],
  chat: [
    [2, "Ready when they are!"],
    [1, "Patience, Glide."],
    [0, "Good things take a moment."],
  ],
  idle: [
    [0, "Something new ahead?"],
    [1, "Perhaps an opportunity."],
    [2, "Sounds like an adventure!"],
  ],
};
const alternate: Record<string, Line[]> = {
  closed: [
    [1, "A little privacy."],
    [0, "Eyes closed!"],
  ],
  open: [
    [1, "All clear."],
    [2, "Back in formation!"],
  ],
  email: [[0, "We’re almost there!"]],
  verification: [[2, "Almost ready for takeoff!"]],
  recovery: [
    [1, "It happens."],
    [2, "We’ll be ready when you are."],
  ],
  pending: [[1, "Just a moment…"]],
  error: [
    [0, "Let’s take a breath."],
    [1, "One step at a time."],
  ],
};
const cast: Character[] = ["Stack", "Mark", "Glide"],
  pos = [19, 50, 81];
export type Scene = ReturnType<typeof mount>;
export function mount(
  root: HTMLElement,
  initial: { stage: string; still: boolean },
  returning: boolean,
  privateField: boolean,
) {
  const group = document.createElement("div"),
    bubble = document.createElement("div"),
    toggle = document.createElement("button");
  group.className = "troupe";
  group.ariaHidden = "true";
  group.hidden = true;
  bubble.className = "talk";
  bubble.hidden = true;
  toggle.className = "pause";
  toggle.textContent = "Pause scene";
  // Static editorial content mounts only after the desktop stylesheet is ready.
  const editorial = document.createElement("div");
  editorial.className = "editorial";
  const eyebrow = document.createElement("strong"),
    title = document.createElement("h2"),
    accent = document.createElement("em"),
    copy = document.createElement("p");
  eyebrow.textContent = "YOUR NEXT CHAPTER";
  accent.textContent = "horizon.";
  title.append(
    "Good things are",
    document.createElement("br"),
    "on the ",
    accent,
  );
  copy.textContent =
    "Discover new possibilities, find your direction and take the next step with confidence.";
  editorial.append(eyebrow, title, copy);
  root.append(editorial, group, toggle);
  const abort = new AbortController(),
    { signal } = abort;
  const canvases = cast.map((n, i) => {
    const actor = document.createElement("div"),
      c = document.createElement("canvas");
    actor.className = "actor";
    actor.style.setProperty("--pos", pos[i] + "%");
    c.style.aspectRatio = widths[n] + "/724";
    actor.append(c);
    group.append(actor);
    actor.addEventListener("pointerenter", () => hover(i), { signal });
    actor.addEventListener("pointerleave", () => hover(-1), { signal });
    return c;
  });
  group.append(bubble);
  const media = matchMedia("(prefers-reduced-motion:reduce)"),
    images: Record<string, HTMLImageElement> = {};
  let stage = initial.stage,
    still = initial.still,
    paused = false,
    visible = true,
    ready = false,
    settled = returning,
    active = -1,
    speaker = -1,
    frame = 0,
    x = 0,
    y = 0,
    blink = -1,
    round = 0,
    personal = false,
    interacted = false,
    priority = !["signin", "signup"].includes(stage),
    sway = 0;
  const timers = new Map<string, number>(),
    last = new Map<string, number>();
  function cancel(key: string) {
    clearTimeout(timers.get(key));
    timers.delete(key);
  }
  function later(key: string, ms: number, fn: () => void) {
    cancel(key);
    timers.set(
      key,
      window.setTimeout(() => {
        timers.delete(key);
        fn();
      }, ms),
    );
  }
  const moving = () =>
    ready &&
    !signal.aborted &&
    !paused &&
    !still &&
    !media.matches &&
    visible &&
    !document.hidden;
  const anims = () => group.getAnimations({ subtree: true });
  const previous: string[] = [];
  function draw() {
    if (!ready || signal.aborted) return;
    group.dataset.eyes = privateField ? "closed" : "open";
    canvases.forEach((c, i) => {
      const look = speaker >= 0 ? speaker : active;
      const key = [
        c.height,
        look,
        i === active,
        privateField,
        blink === i,
        look < 0 ? x : 0,
        look < 0 ? y : 0,
        i === 1 ? sway : 0,
      ].join("/");
      if (previous[i] === key) return;
      previous[i] = key;
      paint(
        c,
        cast[i]!,
        images,
        privateField ? 0 : look < 0 ? x : Math.sign(look - i) * 0.84,
        look < 0 ? y : -0.12,
        privateField || blink === i ? 1 : 0,
        i === active ? 8 : sway,
      );
    });
  }
  function size() {
    if (!ready || signal.aborted) return;
    canvases.forEach((c, i) => {
      const h = Math.min(
        532,
        Math.round(c.offsetHeight * Math.min(3, devicePixelRatio)),
      );
      if (c.height !== h || !c.width) {
        c.width = Math.round((h * widths[cast[i]!]) / 724);
        c.height = h;
      }
    });
    draw();
  }
  function quiet() {
    cancel("line");
    cancel("gap");
    bubble.getAnimations().forEach((a) => a.cancel());
    bubble.hidden = true;
    bubble.textContent = "";
    speaker = -1;
    personal = false;
    draw();
  }
  function say(key: string, q = lines[key] ?? lines.error!, force = false) {
    if (!moving() || (privateField && key !== "closed")) return;
    if (
      !force &&
      performance.now() - (last.get(key) ?? -Infinity) <
        (key === "greet" ? 12000 : 30000)
    )
      return;
    if (last.has(key) && alternate[key]) q = alternate[key]!;
    last.set(key, performance.now());
    quiet();
    personal = key === "greet";
    function next(k: number) {
      const line = q[k];
      if (!line || !moving()) {
        quiet();
        return;
      }
      const [i, text] = line;
      speaker = i;
      bubble.hidden = false;
      bubble.textContent = text;
      bubble.style.left = pos[i] + "%";
      bubble.animate(
        [
          { opacity: 0, transform: "translateY(5px)" },
          { opacity: 1, transform: "none" },
        ],
        180,
      );
      if (settled && !privateField)
        canvases[i]!.animate(
          { rotate: ["0deg", i === 1 ? "2deg" : "-2deg", "0deg"] },
          540,
        );
      draw();
      later("line", Math.max(2050, text.length * 72), () => {
        bubble.animate([{ opacity: 1 }, { opacity: 0 }], 160);
        later("gap", 170, () => {
          bubble.hidden = true;
          later("gap", 200, () => next(k + 1));
        });
      });
    }
    next(0);
  }
  let greeted = false;
  function typing(read: () => string, composing: boolean) {
    cancel("name");
    if (personal) quiet();
    greeted = false;
    if (!composing && moving())
      later("name", 1100, () => {
        const raw = read();
        if (Array.from(raw.trim()).length >= 2) {
          greet(raw);
          greeted = true;
        }
      });
  }
  function completed(raw: string) {
    cancel("name");
    if (!greeted) greet(raw);
    greeted = true;
  }
  function greet(raw: string) {
    if (priority || privateField || !moving()) return;
    interacted = true;
    const v = raw.slice(0, 120).trim().replace(/\s+/gu, " ");
    const name =
      /^\p{L}[\p{L}\p{M} ’'.-]*$/u.test(v) && Array.from(v).length <= 28
        ? v
        : "";
    say(
      "greet",
      last.has("greet")
        ? [
            [0, name ? "Hello, " + name + "!" : "Nice to meet you!"],
            [1, "A pleasure."],
            [2, "Ready to explore?"],
          ]
        : [
            [0, "Hello there!"],
            [
              1,
              name
                ? "Lovely to meet you, " + name + "."
                : "Lovely to meet you.",
            ],
            [2, "Welcome aboard!"],
          ],
    );
  }
  function hover(i: number) {
    cancel("hover");
    if (!moving() || !settled || privateField || priority) return;
    active = i;
    draw();
    if (i < 0) return;
    if (canvases[i]!.getAnimations().some((a) => a.id === "greeting")) return;
    canvases[i]!.animate(
      {
        transform: [
          "none",
          [
            "rotate(-5deg) translateY(-3px)",
            "rotate(3deg)",
            "translateY(-12px) rotate(-6deg)",
          ][i]!,
          "none",
        ],
      },
      { duration: 710, id: "greeting" },
    );
    later("hover", 380, () => {
      if (!personal && !privateField && speaker < 0)
        say("hover" + i, [
          [i, ["Hey there!", "Hello, explorer.", "Ready to take off?"][i]!],
        ]);
    });
  }
  function privacy(on: boolean) {
    cancel("leave");
    if (!on) {
      later("leave", 110, () => {
        if (document.activeElement?.matches("[data-private]")) return;
        privateField = false;
        quiet();
        if (!priority) say("open");
      });
      return;
    }
    if (privateField) return;
    cancel("name");
    privateField = true;
    interacted = true;
    active = blink = -1;
    x = y = 0;
    cancel("hover");
    quiet();
    say("closed");
  }
  function rest() {
    if (!moving()) return;
    later("blink", 3700 + (round % 3) * 730, () => {
      if (!privateField) {
        blink = round++ % 3;
        draw();
        if (speaker < 0 && active < 0)
          canvases[blink]!.animate({ translate: ["0", "0 -2px", "0"] }, 1300);
        later("eye", 135, () => {
          blink = -1;
          draw();
        });
      }
      rest();
    });
    if (!last.has("idle") && !timers.has("idle"))
      later("idle", 48500, () => {
        if (
          !priority &&
          !privateField &&
          speaker < 0 &&
          !document.activeElement?.closest("form")
        )
          say("idle");
      });
  }
  function arrive() {
    function step(n: number) {
      sway = n < 8 ? (n % 2 ? 8 : -8) * (1 - n / 9) : 0;
      draw();
      if (n < 8) later("step", 235, () => step(n + 1));
    }
    later("step", 340, () => step(0));
    settled = false;
    interacted = false;
    group.dataset.phase = "entrance";
    const walk = [0, -3, 0, 3, 0, -3, 0, 3, 0, -2, 0, 1, 0].map((deg, j) => ({
      transform:
        "translateY(" + (j % 2 ? -5 : 0) + "px) rotate(" + deg + "deg)",
    }));
    canvases.forEach((c, i) => {
      const actor = c.parentElement!,
        duration = [2070, 2440, 2160][i]!,
        delay = [0, 190, 1130][i]!;
      const path =
        i === 2
          ? [
              "translate(195%,-120%) rotate(-9deg)",
              "translate(66%,-114%) rotate(7deg)",
              "translate(18%,-56%) rotate(4deg)",
              "translate(0,-1%) rotate(-2deg)",
              "none",
            ]
          : [i ? "translateX(65cqw)" : "translateX(-37cqw)", "translateX(0)"];
      actor.animate(
        { transform: path },
        {
          duration,
          delay,
          fill: "backwards",
          easing: "cubic-bezier(.22,.38,.4,1)",
        },
      );
      if (i < 2) c.animate(walk, { duration, delay, easing: "ease-out" });
    });
    later("arrival", 3300, () => {
      settled = true;
      group.dataset.phase = "settled";
      rest();
      if (!interacted && !privateField) say(stage, undefined, true);
    });
  }
  function stop() {
    for (const k of timers.keys()) cancel(k);
    cancelAnimationFrame(frame);
    frame = 0;
    anims().forEach((a) => a.cancel());
    active = blink = -1;
    sway = 0;
    x = y = 0;
    privateField = !!document.activeElement?.matches("[data-private]");
    quiet();
  }
  function sync() {
    if (!ready) return;
    stop();
    settled = true;
    toggle.hidden = still || media.matches;
    toggle.textContent = paused ? "Resume scene" : "Pause scene";
    group.dataset.phase = moving() ? "settled" : "suspended";
    if (moving()) rest();
  }
  function update(v: string) {
    cancel("name");
    greeted = false;
    stage = v;
    interacted = true;
    priority = !["signin", "signup"].includes(v);
    active = -1;
    cancel("hover");
    cancel("leave");
    privateField = !!document.activeElement?.matches("[data-private]");
    quiet();
    if (priority) say(lines[stage] ? stage : "error");
    else say(stage, lines[stage]!.slice(0, 1));
  }
  function demo(i: number) {
    if (!moving() || privateField || priority || i < 0) return;
    if (!i) {
      stop();
      arrive();
    } else if (i === 1) {
      last.delete("greet");
      greet("Preetham");
    } else {
      interacted = true;
      say("chat", undefined, true);
    }
  }
  const ro = new ResizeObserver(size),
    io = new IntersectionObserver(([e]) => {
      if (visible !== e!.isIntersecting) {
        visible = !visible;
        sync();
      }
    });
  ro.observe(root);
  io.observe(root);
  document.addEventListener("visibilitychange", sync, { signal });
  media.addEventListener("change", sync, { signal });
  toggle.onclick = () => {
    paused = !paused;
    sync();
  };
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!moving() || !settled || privateField || priority || speaker >= 0)
        return;
      x = Math.min(1, Math.max(-1, (e.clientX / root.clientWidth - 0.5) * 2));
      y = Math.min(1, Math.max(-1, (e.clientY / root.clientHeight - 0.68) * 2));
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          draw();
        });
    },
    { signal },
  );
  Promise.all(
    ["Stack", "book", "tassel", "Glide"].map(async (n) => {
      const img = new Image();
      img.src = "/hero/" + n + ".webp";
      await img.decode();
      images[n] = img;
    }),
  )
    .then(() => {
      if (signal.aborted) return;
      ready = true;
      group.hidden = false;
      size();
      sync();
      performance.mark("scene-ready");
      const demoKey = new URLSearchParams(location.search).get("demo");
      if (!moving()) return;
      if (demoKey === "privacy")
        document.querySelector<HTMLInputElement>("[data-private]")?.focus();
      else if (demoKey === "name") demo(1);
      else if (demoKey === "chat") demo(2);
      else if (!["signin", "signup"].includes(stage)) update(stage);
      else if (!returning && !interacted && !privateField) arrive();
    })
    .catch(() => {
      toggle.hidden = true;
      group.hidden = true;
    });
  return {
    dispose() {
      abort.abort();
      stop();
      io.disconnect();
      ro.disconnect();
      canvases.forEach((c) => (c.width = c.height = 0));
      root.replaceChildren();
    },
    motion(v: boolean) {
      still = v;
      sync();
    },
    stage: update,
    privacy,
    greet,
    typing,
    completed,
    demo,
    event(key: string) {
      if (key === "email" && personal) last.set("email", performance.now());
      if (key === "name" && personal) {
        quiet();
        return;
      }
      if (!priority && !personal && !privateField) {
        interacted = true;
        say(key);
      }
    },
  };
}
