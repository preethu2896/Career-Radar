import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_PROFILE_FILTERS,
  loadProfileCompany,
  loadProfileJobs,
  loadProfileOverview,
  profileKey,
  profileLocation,
  profilePages,
  readProfileLocation,
  type ProfileCompany,
  type ProfileJobs,
  type ProfileFilters,
} from "../services/companyProfileState.js";
const overviewCache = new Map<string, { at: number; text: string | null }>();
export function useCompanyProfile(path: string) {
  const [company, setCompany] = useState<ProfileCompany | null>(null),
    [companyLoading, setCompanyLoading] = useState(true),
    [companyError, setCompanyError] = useState(false),
    [companyRevision, setCompanyRevision] = useState(0),
    [state, setState] = useState(() => readProfileLocation(location.search)),
    [data, setData] = useState<ProfileJobs | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [unavailable, setUnavailable] = useState(false),
    [revision, setRevision] = useState(0),
    [overview, setOverview] = useState<string | null>(null);
  const force = useRef(false),
    restoring = useRef(false),
    initial = useRef(true);
  const { filters, page } = state,
    key = profileKey(company?.id ?? "", filters);
  useEffect(() => {
    let active = true;
    const c = new AbortController();
    setCompanyLoading(true);
    setCompanyError(false);
    setCompany(null);
    setOverview(null);
    void loadProfileCompany(path, c.signal, companyRevision > 0)
      .then((v) => {
        if (active) {
          setCompany(v);
          setOverview(v?.description ?? null);
        }
      })
      .catch(() => {
        if (active) setCompanyError(true);
      })
      .finally(() => {
        if (active) setCompanyLoading(false);
      });
    return () => {
      active = false;
      c.abort();
    };
  }, [path, companyRevision]);
  useEffect(() => {
    const restore = () => {
      restoring.current = true;
      initial.current = true;
      setState(readProfileLocation(location.search));
      setRevision(0);
    };
    addEventListener("popstate", restore);
    return () => removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    if (!company) return;
    let active = true;
    const c = new AbortController();
    setLoading(true);
    setData(null);
    setError(false);
    setUnavailable(false);
    const timer = setTimeout(
      () => {
        const url = profileLocation(path, filters, page);
        if (!restoring.current && location.pathname + location.search !== url)
          history.pushState({}, "", url);
        restoring.current = false;
        const cursor = profilePages.cursor(key, page);
        if (page > 20 || (page > 1 && cursor === undefined)) {
          setUnavailable(true);
          setLoading(false);
          return;
        }
        const refresh = force.current,
          cached = !refresh ? profilePages.get(key, page) : null;
        void (
          cached
            ? Promise.resolve(cached)
            : loadProfileJobs(company.id, filters, cursor, c.signal, refresh)
        )
          .then((v) => {
            if (!active) return;
            if (v.cursorReset && page > 1) {
              profilePages.clear(key);
              force.current = true;
              setUnavailable(true);
              return;
            }
            if (!cached) profilePages.put(key, page, v);
            force.current = false;
            setData(v);
          })
          .catch((e) => {
            if (!active) return;
            force.current = true;
            if (e?.message === "CATALOGUE_CURSOR_EXPIRED") {
              profilePages.clear(key);
              setUnavailable(true);
            } else setError(true);
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      },
      initial.current ? 0 : 400,
    );
    initial.current = false;
    return () => {
      active = false;
      clearTimeout(timer);
      c.abort();
    };
  }, [company?.id, key, page, revision, path]);
  // Source overview is independent of job search/page state: one optional fallback, not per-card fetches.
  useEffect(() => {
    if (!company || company.description || !data?.rows.length || overview)
      return;
    let active = true;
    const c = new AbortController(),
      saved = overviewCache.get(company.id);
    if (saved && Date.now() - saved.at < 30000) {
      setOverview(saved.text);
      return;
    }
    void loadProfileOverview(company, data.rows, c.signal)
      .then((text) => {
        if (!active) return;
        overviewCache.delete(company.id);
        overviewCache.set(company.id, { at: Date.now(), text });
        while (overviewCache.size > 4)
          overviewCache.delete(overviewCache.keys().next().value!);
        setOverview(text);
      })
      .catch(() => {});
    return () => {
      active = false;
      c.abort();
    };
  }, [company?.id, !!data, overview]);
  function change(f: ProfileFilters) {
    setState({ filters: f, page: 1 });
    setRevision(0);
  }
  return {
    company,
    companyLoading,
    companyError,
    overview,
    data,
    loading,
    error,
    unavailable,
    filters,
    page,
    pages: company ? profilePages.reachable(key) : [1],
    change,
    onPage: (page: number) => {
      initial.current = true;
      setState((s) => ({ ...s, page }));
    },
    retry: () => {
      force.current = true;
      initial.current = true;
      setRevision((n) => n + 1);
    },
    retryCompany: () => setCompanyRevision((n) => n + 1),
    recover: () => {
      profilePages.clear(key);
      force.current = true;
      initial.current = true;
      setState((s) => ({ ...s, page: 1 }));
      setRevision((n) => n + 1);
    },
    reset: () => change({ ...DEFAULT_PROFILE_FILTERS }),
  };
}
