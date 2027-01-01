// Start the responsive poster only on the landing route. Other routes must not download meadow artwork.
if (typeof document !== "undefined" && location.pathname === "/") {
  const poster = document.createElement("link");
  poster.rel = "preload";
  poster.as = "image";
  poster.fetchPriority = "high";
  poster.href = matchMedia("(max-width: 600px)").matches ? "/hero/phone.webp" : "/hero/field.webp";
  document.head.append(poster);
}
