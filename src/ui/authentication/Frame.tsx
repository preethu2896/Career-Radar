import {
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { ArrowLeft } from "lucide-react";
import type { Scene } from "./scene.js";
import "./style.css";

const Active = createContext<{ current: Scene | null }>({ current: null });
export const useCompanions = () => useContext(Active);
const desktop =
  "(min-width:1000px) and (min-height:560px) and (hover:hover) and (pointer:fine)";
export default function Frame({
  path,
  children,
}: {
  path: string;
  children: ReactNode;
}) {
  const [wide, setWide] = useState(() => matchMedia(desktop).matches);
  const ref = useRef<HTMLDivElement>(null),
    api = useRef<Scene | null>(null),
    entered = useRef(false);
  const mode =
    path === "/login"
      ? "signin"
      : path === "/signup"
        ? "signup"
        : path === "/forgot-password"
          ? "recovery"
          : "reset";
  const current = useRef(mode);
  useEffect(() => {
    const media = matchMedia(desktop),
      resize = () => setWide(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  useLayoutEffect(() => {
    current.current = mode;
    api.current?.reset();
    api.current?.stage(mode);
  }, [mode]);
  useEffect(() => {
    if (!wide) return;
    let removed = false;
    void import("./scene.js")
      .then(({ mount }) => {
        if (removed || !ref.current) return;
        api.current = mount(
          ref.current,
          current.current,
          entered.current,
          !!document.activeElement?.matches("[data-private]"),
        );
        entered.current = true;
      })
      .catch(() => {
        /* Optional artwork must never block the Clerk form. */
      });
    return () => {
      removed = true;
      api.current?.dispose();
      api.current = null;
    };
  }, [wide]);
  return (
    <main className="cr-auth9">
      <div className={"composition" + (wide ? " split" : "")}>
        {wide && (
          <aside className="meadow" key="scene">
            <div ref={ref} className="stage" />
          </aside>
        )}
        <section
          key="fields"
          className="login-panel"
          onResetCapture={() => api.current?.reset()}
        >
          <header className="identity">
            <a href="/" className="radar-brand" aria-label="CareerRadar home">
              <img src="/hero/logo.png" width="28" height="28" alt="" />
              <span>
                career<span>radar</span>
              </span>
            </a>
            <a className="back" href="/">
              <ArrowLeft size={16} />
              Back to CareerRadar
            </a>
          </header>
          <Active.Provider value={api}>{children}</Active.Provider>
        </section>
      </div>
    </main>
  );
}
