import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import App from "../src/ui/App.js";
import { useSiteAccount } from "../src/ui/SiteHeader.js";

vi.mock("../src/ui/SiteHeader.js", () => ({ useSiteAccount: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

function header(account: Partial<ReturnType<typeof useSiteAccount>>) {
  vi.stubGlobal("window", {
    location: { pathname: "/", search: "", hash: "" },
  });
  vi.mocked(useSiteAccount).mockReturnValue({
    snapshot: null,
    userId: null,
    loading: false,
    error: "",
    retry: vi.fn(),
    ...account,
  });
  const html = renderToStaticMarkup(createElement(App));
  return html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
}

it("exposes each direct destination once and keeps the guide on the homepage", () => {
  const nav = header({});
  for (const href of [
    "/",
    "/jobs",
    "/companies",
    "#how-it-works",
    "/pricing",
    "/about#what-we-do",
  ]) {
    expect(nav.split('href="' + href + '"')).toHaveLength(2);
  }
  expect(nav).toContain("Sign in");
  expect(nav).toContain('aria-expanded="false"');
  expect(nav).not.toContain('href="/profile"');
});

it("keeps pending and retry states distinct from signed-out access", () => {
  const pending = header({ loading: true });
  expect(pending).toContain('aria-label="Loading account"');
  expect(pending).not.toContain("Sign in");
  const retry = header({ error: "offline" });
  expect(retry).toContain("Retry account");
  expect(retry).not.toContain("Sign in");
});

it("retains the existing account destinations and sign-out control", () => {
  const nav = header({ userId: "test-only" });
  for (const href of [
    "/profile",
    "/settings",
    "/settings#settings-subscription",
  ]) {
    expect(nav).toContain('href="' + href + '"');
  }
  expect(nav).toContain("Sign out");
  expect(nav).not.toContain("Sign in");
});
