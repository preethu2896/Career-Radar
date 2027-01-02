import { createRoot } from "react-dom/client";
import { JobsPage } from "../../src/ui/JobsPage";
export function mount(el) {
  const root = createRoot(el);
  root.render(<JobsPage />);
  return () => root.unmount();
}
