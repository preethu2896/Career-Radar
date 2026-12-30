function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? "brand-light" : ""}`}>
      <span className="brand-dot" />
      career<span>radar</span>
    </div>
  );
}

export function BrandIdentity() {
  return (
    <>
      <img
        className="cr-navbar-mark"
        src="/hero/logo.png"
        width={28}
        height={28}
        alt=""
        aria-hidden="true"
        decoding="async"
      />
      <Logo />
    </>
  );
}
