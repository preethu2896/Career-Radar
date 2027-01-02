import { isValidResume } from "../../src/services/onboarding";
let active;
export function stop() {
  active?.();
}
export async function valid(f) {
  return (
    !!f?.size && isValidResume(f) && (await f.slice(0, 5).text()) === "%PDF-"
  );
}
export function extract(file, mode = "extended", deadline = 15000) {
  stop();
  return new Promise((resolve) => {
    let w, t;
    function end(result) {
      clearTimeout(t);
      w?.terminate();
      if (active === cancel) active = null;
      resolve(result);
    }
    function cancel() {
      end({ status: "cancelled" });
    }
    active = cancel;
    try {
      w = new Worker(new URL("./worker.js", import.meta.url), {
        type: "module",
      });
      t = setTimeout(() => end({ status: "timeout" }), deadline);
      w.onmessage = (e) => {
        if (e.data?.status) end(e.data);
      };
      w.onerror = (e) => {
        e.preventDefault();
        end({ status: "error" });
      };
      w.postMessage({ file, mode });
    } catch {
      end({ status: "error" });
    }
  });
}
