import { useEffect, useRef, useState } from "react";
// Eye geometry and textile painting reused from the approved heroAnimation rig.
// Isolated review adapter only; the landing renderer and its lifecycle are untouched.
const widths = { Mark: 586, Stack: 766 },
  eyes = {
    Mark: [
      [198, 258, 46, 219, 236],
      [324, 226, 44, 343, 204],
    ],
    Stack: [
      [400, 285, 51, 427, 278],
      [497, 264, 49, 524, 254],
    ],
  };
const decoded = new Map<string, Promise<HTMLImageElement>>();
function load(name: string) {
  let p = decoded.get(name);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = "/hero/" + name + ".webp";
    });
    decoded.set(name, p);
  }
  return p;
}
export function Mascot({
  name,
  motion,
  focus,
}: {
  name: "Mark" | "Stack";
  motion: boolean;
  focus: "neutral" | "form" | "password" | "pending" | "acknowledge";
}) {
  const [compact, setCompact] = useState(
    () => matchMedia("(max-width:850px)").matches,
  );
  useEffect(() => {
    const m = matchMedia("(max-width:850px)"),
      f = () => setCompact(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  const ref = useRef<HTMLCanvasElement>(null),
    focusRef = useRef(focus),
    [painted, setPainted] = useState(false);
  focusRef.current = focus;
  useEffect(() => {
    const canvas = ref.current!;
    if (!motion) {
      canvas.width = canvas.height = 0;
      setPainted(false);
      return;
    }
    let disposed = false,
      frame = 0,
      timer = 0,
      visible = true,
      images: Record<string, HTMLImageElement> = {},
      stopAt = 0,
      start = 0,
      blink = false;
    const mq = matchMedia("(prefers-reduced-motion:reduce)"),
      c = canvas.getContext("2d")!,
      W = widths[name];
    const canMove = () => motion && !mq.matches && !document.hidden && visible;
    function draw(lid = 0, breath = 0) {
      if (
        disposed ||
        !images[name] ||
        (name === "Mark" && (!images.book || !images.tassel))
      )
        return;
      const f = canMove() ? focusRef.current : "neutral",
        gx = f === "password" ? -0.22 : f === "form" ? 0.28 : 0.12,
        gy = -0.12;
      c.setTransform(canvas.width / W, 0, 0, canvas.height / 724, 0, 0);
      c.clearRect(0, 0, W, 724);
      c.save();
      c.translate(0, breath);
      if (name === "Mark") {
        c.drawImage(images.tassel!, 0, -1, W, 724);
        c.drawImage(images.book!, 0, 0, W, 724);
      } else c.drawImage(images.Stack!, 0, 0, W, 724);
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
        const s = name === "Stack" ? 25 : 20,
          factor = images[name]!.naturalHeight / 724;
        c.drawImage(
          images[name]!,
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
      canvas.dataset.draws = String(Number(canvas.dataset.draws || 0) + 1);
    }
    function schedule() {
      clearTimeout(timer);
      if (canMove()) timer = window.setTimeout(() => burst(true), 8000);
    }
    function tick(now: number) {
      frame = 0;
      if (!canMove()) {
        draw();
        return;
      }
      const p = Math.min(1, (now - start) / Math.max(1, stopAt - start));
      draw(
        blink ? Math.sin(Math.PI * p) ** 2 : 0,
        blink ? 0 : -1.1 * Math.sin(Math.PI * p),
      );
      if (now < stopAt) frame = requestAnimationFrame(tick);
      else {
        draw();
        schedule();
      }
    }
    function burst(close = false) {
      if (disposed) return;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      if (!canMove()) {
        draw();
        return;
      }
      blink = close;
      start = performance.now();
      stopAt = start + (close ? 240 : 600);
      frame = requestAnimationFrame(tick);
    }
    function size() {
      if (!images[name]) return;
      const height = Math.max(
          1,
          Math.min(
            images[name]!.naturalHeight,
            Math.round(
              canvas.clientHeight * Math.min(devicePixelRatio || 1, 3),
            ),
          ),
        ),
        width = Math.round((height * W) / 724);
      if (canvas.height !== height || canvas.width !== width) {
        canvas.height = height;
        canvas.width = width;
      }
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      draw();
    }
    function sync() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      draw();
      schedule();
    }
    const react = () => burst(false);
    const resize = new ResizeObserver(size),
      io = new IntersectionObserver(([e]) => {
        visible = !!e?.isIntersecting;
        sync();
      });
    resize.observe(canvas);
    io.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    mq.addEventListener("change", sync);
    canvas.addEventListener("mascot-focus", react);
    Promise.all(
      (name === "Mark" ? ["Mark", "book", "tassel"] : ["Stack"]).map(
        async (n) => {
          images[n] = await load((compact ? "m" : "") + n);
        },
      ),
    )
      .then(() => {
        if (disposed) return;
        size();
        setPainted(true);
        schedule();
      })
      .catch(() => {
        if (!disposed) setPainted(false);
      });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      resize.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      mq.removeEventListener("change", sync);
      canvas.removeEventListener("mascot-focus", react);
      canvas.width = canvas.height = 0;
    };
  }, [name, motion, compact]);
  useEffect(() => {
    ref.current?.dispatchEvent(new Event("mascot-focus"));
  }, [focus]);
  return (
    <div
      className="mascot-art"
      style={{ aspectRatio: String(widths[name] / 724) }}
      data-character={name}
      aria-hidden="true"
    >
      <picture style={{ visibility: motion && painted ? "hidden" : undefined }}>
        <source media="(max-width:850px)" srcSet={"/hero/m" + name + ".webp"} />
        <img
          src={"/hero/" + name + ".webp"}
          alt=""
          width={name === "Mark" ? 431 : 563}
          height="532"
          onError={(e) => {
            e.currentTarget.style.visibility = "hidden";
          }}
        />
      </picture>
      <canvas
        ref={ref}
        style={{ visibility: motion && painted ? "visible" : "hidden" }}
      />
    </div>
  );
}
