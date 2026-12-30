export function setupSwipe(dialog, move) {
  let origin = null;
  dialog.addEventListener(
    "touchstart",
    (event) => {
      origin =
        event.touches.length === 1 && !(window.visualViewport?.scale > 1)
          ? event.touches[0]
          : null;
    },
    { passive: true },
  );
  dialog.addEventListener("touchcancel", () => {
    origin = null;
  });
  dialog.addEventListener("touchend", (event) => {
    const start = origin;
    origin = null;
    if (!start || event.touches.length || window.visualViewport?.scale > 1)
      return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    if (Math.abs(dx) < 48 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    event.preventDefault();
    move(dx < 0 ? 1 : -1);
  });
}

export function isPlainClick(event) {
  return (
    event.button === 0 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function setupNavigation(tiles, showTheme, showPhoto) {
  const bar = document.querySelector(".themes");
  const rail = bar?.querySelector(".theme-rail");
  const all = bar?.querySelector(".all");
  const links = [...document.querySelectorAll("[data-theme]")];
  const groups = Array.from(
    document.querySelectorAll(".theme-rail button"),
    (button) => ({
      button,
      panel: document.getElementById(button.getAttribute("aria-controls")),
    }),
  );
  const title = document.title;
  const favicon = document.head.querySelector('link[rel="icon"]');
  const photos = new Map(tiles.map((tile) => [tile.dataset.photo, tile]));
  const home = new URL(".", import.meta.url);
  const members = new Map(
    links.map((link) => [
      link,
      link.dataset.photos.split(" ").map((id) => photos.get(id)),
    ]),
  );
  let activeTheme = null;
  let afterPoem;

  function expand(active) {
    for (const { button, panel } of groups) {
      const open = button === active;
      button.setAttribute("aria-expanded", open);
      panel.hidden = !open;
    }
  }

  function markCurrent(link) {
    expand(null);
    const current = link ?? all;
    bar.querySelector("[aria-current]")?.removeAttribute("aria-current");
    current.setAttribute("aria-current", "page");
    const name = current.textContent;
    document.title = link ? name + " · " + title : title;
    document.querySelector("h1").textContent = name;

    let focus = current;
    for (const { button, panel } of groups) {
      const selected = panel.contains(current);
      button.querySelector("span").textContent = selected ? " · " + name : "";
      if (selected) focus = button;
    }
    if (focus === all) rail.scrollLeft = 0;
    else focus.scrollIntoView({ block: "nearest", inline: "nearest" });
    fadeEdges();
    return focus;
  }

  function refreshFavicon() {
    if (!favicon) return;
    // WebKit can still report the previous URL during popstate.
    setTimeout(() => document.head.append(favicon), 0);
  }

  function update({ resetScroll = false } = {}) {
    const url = new URL(location.href);
    const id = url.pathname.slice(home.pathname.length).replace(/\/$/, "");
    const tile = photos.get(id);
    if (tile) url.href = tile.href;

    // Keep the filter in this tab's history, out of shared photo URLs.
    const slug = tile ? history.state?.theme : url.searchParams.get("theme");
    let theme = links.find((a) => a.dataset.theme === slug);
    if (tile && theme && !members.get(theme).includes(tile)) {
      theme = undefined;
    }
    if (tile || !theme) url.searchParams.delete("theme");
    if (url.href !== location.href)
      history.replaceState(history.state, "", url);

    if (theme !== activeTheme) {
      activeTheme = theme;
      showTheme(members.get(theme) ?? tiles, resetScroll);
    } else if (resetScroll) window.scrollTo(0, 0);
    refreshFavicon();
    const focus = bar && markCurrent(theme);
    showPhoto?.(tile, history.state?.poem === id && !!tile?.dataset.verse);
    return focus;
  }

  function selectPhoto(tile, poem = false) {
    if (poem) {
      history.pushState(
        { ...history.state, poem: tile.dataset.photo },
        "",
        tile.href,
      );
      showPhoto(tile, true);
      return;
    }
    if (history.state?.poem) {
      if (!tile && history.state.fromGallery) return history.go(-2);
      afterPoem = tile;
      return history.back();
    }
    if (!tile && history.state?.fromGallery) return history.back();
    const url = tile ? tile.href : home.href;
    if (tile && location.pathname === home.pathname) {
      const theme = activeTheme?.dataset.theme;
      // Keep the gallery at the last photo when Back closes the viewer.
      history.scrollRestoration = "manual";
      history.pushState({ fromGallery: true, theme }, "", url);
    } else history.replaceState(history.state, "", url);
    refreshFavicon();
    showPhoto(tile);
  }

  function fadeEdges() {
    rail.classList.toggle("more-left", rail.scrollLeft > 1);
    rail.classList.toggle(
      "more-right",
      rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 1,
    );
  }

  window.addEventListener("popstate", () => {
    if (afterPoem === undefined) return update();
    const tile = afterPoem;
    afterPoem = undefined;
    selectPhoto(tile);
  });
  if (history.state?.poem) history.back();
  else update();
  if (!bar) return selectPhoto;

  let anchor = window.scrollY;
  window.addEventListener("scroll", () => {
    const y = Math.max(0, window.scrollY);
    if (document.querySelector("dialog[open]")) {
      anchor = y;
      return;
    }
    if (y > 0 && Math.abs(y - anchor) < 8) return;
    bar.classList.toggle("scrolled-down", y > anchor && y > bar.offsetHeight);
    anchor = y;
  });

  rail.addEventListener("scroll", fadeEdges);
  new ResizeObserver(fadeEdges).observe(rail);

  bar.addEventListener("click", (event) => {
    const button = event.target.closest("button[aria-controls]");
    if (button) {
      expand(button.getAttribute("aria-expanded") === "true" ? null : button);
      return;
    }
    const link = event.target.closest("a");
    if (!link || !isPlainClick(event)) return;
    event.preventDefault();
    const url = new URL(location.href);
    if (link === all) url.searchParams.delete("theme");
    else url.searchParams.set("theme", link.dataset.theme);
    if (url.href !== location.href) history.pushState(null, "", url);
    const active = update({ resetScroll: true });
    if (event.detail === 0) active.focus({ preventScroll: true });
  });

  bar.addEventListener("keydown", (event) => {
    const button = event.target.closest("button[aria-controls]");
    if (button && event.key === "ArrowDown") {
      event.preventDefault();
      expand(button);
      bar.querySelector(".theme-panel:not([hidden]) a").focus();
    }
    if (event.key === "Escape") {
      bar.querySelector('[aria-expanded="true"]')?.focus();
      expand(null);
    }
  });

  function closeOutside(event) {
    if (!bar.contains(event.target)) expand(null);
  }
  document.addEventListener("click", closeOutside);
  document.addEventListener("focusin", closeOutside);

  return selectPhoto;
}
