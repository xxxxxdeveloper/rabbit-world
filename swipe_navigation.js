/* ==========================================================================
   SARN-FUN RABBIT LAND — 4-Page Circular Swipe Navigation Module
   Single Source of Truth:
     - 4 Real Pages (Circular):
         Page 1: index.html          (แนะนำฟาร์ม)
         Page 2: infographic.html    (ข้อมูลทั่วไป)
         Page 3: rabbit.html         (กระต่ายในฟาร์ม)
         Page 4: search_rabbits.html (ค้นหากระต่าย)
     - Architecture:
         1. PageState            — Single source of truth (currentPage, circular math)
         2. FormStateStore       — Fallback state preservation (sessionStorage)
         3. SwipeDetector        — Passive touch gesture recognition + safety guards
         4. NavigationController — Zero-reload slide deck + History API + MPA fallback
         5. SwipeUIIndicator     — Fixed bottom 4 equal-size tappable dots + drag hint
   ========================================================================== */
(function (global) {
  "use strict";

  const TRANSITION_KEY = "rw_swipe_nav_transition";
  const FORM_STATE_PREFIX = "rw_swipe_form_state:";
  const PANE_QUERY_FLAG = "rw_pane";

  const DEFAULT_PAGES = [
    {
      path: "index.html",
      aliases: ["", "/", "index", "index.html"],
      label: "แนะนำฟาร์ม",
      title: "แนะนำฟาร์ม — sarn-fun rabbit land"
    },
    {
      path: "infographic.html",
      aliases: ["infographic", "infographic.html"],
      label: "ข้อมูลทั่วไป",
      title: "Infographic — sarn-fun rabbit land"
    },
    {
      path: "rabbit.html",
      aliases: ["rabbit", "rabbit.html"],
      label: "กระต่ายในฟาร์ม",
      title: "กระต่ายในฟาร์ม — sarn-fun rabbit land"
    },
    {
      path: "search_rabbits.html",
      aliases: ["search_rabbits", "search_rabbits.html"],
      label: "ค้นหากระต่าย",
      title: "ค้นหากระต่าย / Scan Microchip — sarn-fun rabbit land"
    }
  ];

  const DEFAULT_CONFIG = {
    minDistancePx: 50,
    deliberateDistancePx: 95,
    minVelocityPxPerMs: 0.2,
    maxDurationMs: 850,
    maxVerticalDriftPx: 75,
    horizontalRatio: 1.35,
    verticalCancelRatio: 1.1,
    edgeGuardPx: 20,
    hintThresholdPx: 24,
    transitionMs: 280,
    cooldownMs: 300
  };

  function isEmbeddedPaneWindow() {
    try {
      const qs = new URLSearchParams(global.location.search || "");
      if (qs.get(PANE_QUERY_FLAG) === "1") return true;
      return global.self !== global.top;
    } catch (_) {
      return false;
    }
  }

  // Hide embedded duplicate nav immediately before paint
  if (typeof document !== "undefined" && isEmbeddedPaneWindow()) {
    document.documentElement.classList.add("rw-embedded-pane");
  }

  /* ------------------------------------------------------------------------
     1. PageState — Single Source of Truth (Circular 4-Page Navigation)
     ------------------------------------------------------------------------ */
  class PageState {
    constructor(pages) {
      this.pages = Array.isArray(pages) && pages.length ? pages : DEFAULT_PAGES;
      this.totalPages = this.pages.length;
      this.currentIndex = this.resolveIndex(global.location.pathname);
    }

    getSlug(pathname) {
      const raw = String(pathname || "");
      const clean = raw.split("?")[0].split("#")[0];
      return clean.substring(clean.lastIndexOf("/") + 1).toLowerCase();
    }

    resolveIndex(pathname) {
      const slug = this.getSlug(pathname);
      for (let i = 0; i < this.pages.length; i++) {
        const page = this.pages[i];
        if (page.path.toLowerCase() === slug) return i;
        if (Array.isArray(page.aliases) && page.aliases.includes(slug)) return i;
      }
      return -1;
    }

    isManagedPage() {
      return this.currentIndex >= 0;
    }

    getTotal() {
      return this.totalPages;
    }

    getCurrentPage() {
      return this.isManagedPage() ? this.pages[this.currentIndex] : null;
    }

    getNextIndex() {
      if (!this.isManagedPage()) return -1;
      return (this.currentIndex + 1) % this.totalPages;
    }

    getPrevIndex() {
      if (!this.isManagedPage()) return -1;
      return (this.currentIndex - 1 + this.totalPages) % this.totalPages;
    }

    getNextPage() {
      const idx = this.getNextIndex();
      return idx >= 0 ? this.pages[idx] : null;
    }

    getPrevPage() {
      const idx = this.getPrevIndex();
      return idx >= 0 ? this.pages[idx] : null;
    }

    setIndex(index) {
      if (index < 0 || index >= this.totalPages) return false;
      this.currentIndex = index;
      return true;
    }

    getPositionLabel() {
      if (!this.isManagedPage()) return "";
      return `${this.currentIndex + 1}/${this.totalPages}`;
    }
  }

  /* ------------------------------------------------------------------------
     2. FormStateStore — Preserves non-sensitive input state (Fallback safety)
     ------------------------------------------------------------------------ */
  const FormStateStore = {
    getKey(pagePath) {
      return `${FORM_STATE_PREFIX}${pagePath}`;
    },
    save(pagePath) {
      if (!pagePath) return;
      try {
        const fields = document.querySelectorAll("input[id], textarea[id], select[id]");
        const snapshot = {};
        let hasData = false;
        fields.forEach((el) => {
          if (el.type === "password" || el.type === "file" || el.type === "hidden") return;
          if (el.readOnly || el.disabled || el.hasAttribute("data-no-persist")) return;
          const val = el.type === "checkbox" || el.type === "radio" ? el.checked : el.value;
          if (val !== "" && val !== false) {
            snapshot[el.id] = val;
            hasData = true;
          }
        });
        if (hasData) {
          sessionStorage.setItem(this.getKey(pagePath), JSON.stringify(snapshot));
        } else {
          sessionStorage.removeItem(this.getKey(pagePath));
        }
      } catch (_) {}
    },
    restore(pagePath) {
      if (!pagePath) return;
      try {
        const raw = sessionStorage.getItem(this.getKey(pagePath));
        if (!raw) return;
        const snapshot = JSON.parse(raw);
        if (!snapshot || typeof snapshot !== "object") return;
        Object.entries(snapshot).forEach(([id, val]) => {
          const el = document.getElementById(id);
          if (!el || el.type === "password" || el.type === "file" || el.readOnly || el.disabled) return;
          if (el.type === "checkbox" || el.type === "radio") {
            el.checked = Boolean(val);
          } else if (el.value === "") {
            el.value = String(val);
          }
        });
      } catch (_) {}
    }
  };

  /* ------------------------------------------------------------------------
     3. SwipeDetector — Passive Touch Events + Interactive Safety Guards
     ------------------------------------------------------------------------ */
  const BLOCKED_TARGET_SELECTOR = [
    "input",
    "textarea",
    "select",
    "option",
    "button",
    "a",
    "label",
    "[contenteditable='true']",
    "[role='slider']",
    "svg",
    ".rw-wheel-wrap",
    ".rw-pat-wheel-wrap",
    ".rw-arc",
    ".rw-pat-arc",
    ".rw-modal",
    ".rw-pat-modal",
    ".modal",
    ".offcanvas",
    ".navbar-collapse",
    ".upload-dropzone",
    "[draggable='true']",
    "[data-no-swipe]",
    ".rw-dot-bar",
    "pre",
    "code",
    "details",
    "summary"
  ].join(",");

  const OPEN_OVERLAY_SELECTOR = [
    ".rw-modal:not([hidden])",
    ".rw-pat-modal:not([hidden])",
    ".modal.show",
    ".offcanvas.show",
    "#mainNavbar.show",
    ".navbar-collapse.show",
    "[role='dialog']:not([hidden])"
  ].join(",");

  class SwipeDetector {
    constructor(config, handlers) {
      this.config = Object.assign({}, DEFAULT_CONFIG, config || {});
      this.handlers = handlers || {};
      this.active = false;
      this.lockedAxis = null;
      this.startX = 0;
      this.startY = 0;
      this.startTime = 0;
      this.lastX = 0;
      this.lastY = 0;

      this._onTouchStart = this._onTouchStart.bind(this);
      this._onTouchMove = this._onTouchMove.bind(this);
      this._onTouchEnd = this._onTouchEnd.bind(this);
      this._onTouchCancel = this._onTouchCancel.bind(this);
    }

    isSwipeViewport() {
      if (typeof global.matchMedia === "function") {
        if (global.matchMedia("(max-width: 1024px), (pointer: coarse), (any-pointer: coarse)").matches) {
          return true;
        }
      }
      if ("ontouchstart" in global) return true;
      if (typeof navigator !== "undefined" && Number(navigator.maxTouchPoints || 0) > 0) return true;
      return false;
    }

    hasOpenOverlay() {
      if (document.querySelector(OPEN_OVERLAY_SELECTOR)) return true;
      // Also check parent shell navbar drawer if running inside an embedded pane
      try {
        if (global.self !== global.top && global.parent && global.parent.document) {
          if (global.parent.document.querySelector(OPEN_OVERLAY_SELECTOR)) return true;
        }
      } catch (_) {}
      return false;
    }

    hasActiveTextSelection() {
      try {
        const active = document.activeElement;
        if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
          // Ignore programmatic input.select() (e.g. search_rabbits.html after scan)
          // because touches directly on the input are already blocked by isBlockedTarget()
          return false;
        }
        const sel = global.getSelection ? global.getSelection() : null;
        return Boolean(sel && sel.toString().trim().length > 0);
      } catch (_) {
        return false;
      }
    }

    isInsideHorizontalScroller(target) {
      let node = target instanceof Element ? target : target && target.parentElement;
      while (node && node !== document.body && node !== document.documentElement) {
        if (node.scrollWidth > node.clientWidth + 4) {
          const style = global.getComputedStyle ? global.getComputedStyle(node) : null;
          const overflowX = style ? style.overflowX : "";
          if (overflowX === "auto" || overflowX === "scroll") return true;
        }
        node = node.parentElement;
      }
      return false;
    }

    isBlockedTarget(target) {
      const el = target instanceof Element ? target : target && target.parentElement;
      if (!el) return false;
      if (el.closest(BLOCKED_TARGET_SELECTOR)) return true;
      if (this.isInsideHorizontalScroller(el)) return true;
      return false;
    }

    isEdgeTouch(x) {
      const guard = this.config.edgeGuardPx;
      const vw = global.innerWidth || document.documentElement.clientWidth || 0;
      return x < guard || (vw > 0 && x > vw - guard);
    }

    attach(targetEl) {
      this._target = targetEl || document;
      this._target.addEventListener("touchstart", this._onTouchStart, { passive: true });
      this._target.addEventListener("touchmove", this._onTouchMove, { passive: true });
      this._target.addEventListener("touchend", this._onTouchEnd, { passive: true });
      this._target.addEventListener("touchcancel", this._onTouchCancel, { passive: true });
    }

    detach() {
      if (!this._target) return;
      this._target.removeEventListener("touchstart", this._onTouchStart);
      this._target.removeEventListener("touchmove", this._onTouchMove);
      this._target.removeEventListener("touchend", this._onTouchEnd);
      this._target.removeEventListener("touchcancel", this._onTouchCancel);
      this._target = null;
    }

    _reset(notifyCancel) {
      const wasActive = this.active;
      this.active = false;
      this.lockedAxis = null;
      if (notifyCancel && wasActive && typeof this.handlers.onCancel === "function") {
        this.handlers.onCancel();
      }
    }

    _onTouchStart(e) {
      if (!this.isSwipeViewport()) return;
      if (!e.touches || e.touches.length !== 1) {
        this._reset(true);
        return;
      }
      if (this.hasOpenOverlay() || this.hasActiveTextSelection()) return;

      const touch = e.touches[0];
      if (this.isEdgeTouch(touch.clientX)) return;
      if (this.isBlockedTarget(e.target)) return;

      this.active = true;
      this.lockedAxis = null;
      this.startX = touch.clientX;
      this.startY = touch.clientY;
      this.lastX = touch.clientX;
      this.lastY = touch.clientY;
      this.startTime = Date.now();
    }

    _onTouchMove(e) {
      if (!this.active) return;
      if (!e.touches || e.touches.length !== 1) {
        this._reset(true);
        return;
      }
      if (this.hasOpenOverlay() || this.hasActiveTextSelection()) {
        this._reset(true);
        return;
      }

      const touch = e.touches[0];
      this.lastX = touch.clientX;
      this.lastY = touch.clientY;

      const dx = this.lastX - this.startX;
      const dy = this.lastY - this.startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (!this.lockedAxis) {
        if (absY > 18 && absY > absX * this.config.verticalCancelRatio) {
          this.lockedAxis = "vertical";
          this._reset(true);
          return;
        }
        if (absX > 12 && absX > absY * this.config.horizontalRatio) {
          this.lockedAxis = "horizontal";
        }
      }

      if (this.lockedAxis === "horizontal") {
        if (absY > this.config.maxVerticalDriftPx) {
          this._reset(true);
          return;
        }
        if (typeof this.handlers.onProgress === "function") {
          const direction = dx < 0 ? "left" : "right";
          const ready = absX >= this.config.minDistancePx;
          this.handlers.onProgress({ dx, dy, absX, direction, ready });
        }
      }
    }

    _onTouchEnd(e) {
      if (!this.active) return;

      const endTouch = e && e.changedTouches && e.changedTouches[0];
      if (endTouch) {
        this.lastX = endTouch.clientX;
        this.lastY = endTouch.clientY;
      }

      const dx = this.lastX - this.startX;
      const dy = this.lastY - this.startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const elapsed = Math.max(1, Date.now() - this.startTime);
      const velocity = absX / elapsed;
      const wasHorizontal = this.lockedAxis === "horizontal" || (this.lockedAxis === null && absX >= this.config.minDistancePx && absX >= absY * this.config.horizontalRatio);

      this._reset(false);
      if (typeof this.handlers.onCancel === "function") {
        this.handlers.onCancel();
      }

      if (!wasHorizontal) return;
      if (this.hasOpenOverlay() || this.hasActiveTextSelection()) return;
      if (elapsed > this.config.maxDurationMs) return;
      if (absY > this.config.maxVerticalDriftPx) return;
      if (absX < this.config.minDistancePx) return;
      if (absX < absY * this.config.horizontalRatio) return;

      const fastEnough = velocity >= this.config.minVelocityPxPerMs;
      const farEnough = absX >= this.config.deliberateDistancePx;
      if (!fastEnough && !farEnough) return;

      const direction = dx < 0 ? "left" : "right";
      if (typeof this.handlers.onSwipe === "function") {
        this.handlers.onSwipe(direction, { dx, dy, elapsed, velocity });
      }
    }

    _onTouchCancel() {
      this._reset(true);
    }
  }

  /* ------------------------------------------------------------------------
     4. SwipeUIIndicator — Fixed Bottom 4 Equal-Size Tappable Dots
     ------------------------------------------------------------------------ */
  class SwipeUIIndicator {
    constructor(pageState, onSelectIndex) {
      this.pageState = pageState;
      this.onSelectIndex = onSelectIndex;
      this.barEl = null;
      this.hintEl = null;
      this.dotButtons = [];
    }

    mount() {
      if (!this.pageState.isManagedPage()) return;
      if (document.querySelector(".rw-dot-bar")) return;

      const bar = document.createElement("nav");
      bar.className = "rw-dot-bar";
      bar.setAttribute("aria-label", "ตัวบอกตำแหน่งหน้า (4 หน้า)");

      this.dotButtons = [];
      this.pageState.pages.forEach((page, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "rw-dot-btn";
        btn.setAttribute("data-page-index", String(i));
        btn.setAttribute("aria-label", `ไปหน้า ${i + 1}/${this.pageState.totalPages}: ${page.label}`);

        const dot = document.createElement("span");
        dot.className = "rw-dot-circle";
        dot.setAttribute("aria-hidden", "true");

        btn.appendChild(dot);
        btn.addEventListener("click", () => {
          if (typeof this.onSelectIndex === "function") {
            this.onSelectIndex(i);
          }
        });

        bar.appendChild(btn);
        this.dotButtons.push(btn);
      });

      const hint = document.createElement("div");
      hint.className = "rw-swipe-hint";
      hint.setAttribute("aria-hidden", "true");

      document.body.appendChild(bar);
      document.body.appendChild(hint);

      this.barEl = bar;
      this.hintEl = hint;
      this.sync();
    }

    sync() {
      const activeIdx = this.pageState.currentIndex;
      this.dotButtons.forEach((btn, i) => {
        const active = i === activeIdx;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-current", active ? "page" : "false");
      });
    }

    showHint(direction, ready) {
      if (!this.hintEl) return;
      const target = direction === "left" ? this.pageState.getNextPage() : this.pageState.getPrevPage();
      if (!target) {
        this.hideHint();
        return;
      }
      this.hintEl.textContent = direction === "left" ? `${target.label} →` : `← ${target.label}`;
      this.hintEl.className = `rw-swipe-hint is-visible ${direction === "left" ? "is-left" : "is-right"}${ready ? " is-ready" : ""}`;
    }

    hideHint() {
      if (!this.hintEl) return;
      this.hintEl.className = "rw-swipe-hint";
    }
  }

  /* ------------------------------------------------------------------------
     5. NavigationController — Zero-Reload Circular Deck + History API
        (Gracefully falls back to MPA on file:// protocol)
     ------------------------------------------------------------------------ */
  class NavigationController {
    constructor(pageState, config) {
      this.pageState = pageState;
      this.config = Object.assign({}, DEFAULT_CONFIG, config || {});
      this.isAnimating = false;
      this.lastNavAt = 0;
      this.deckMode = false;
      this.viewportEl = null;
      this.panes = new Map();
      this.paneQueries = new Map();
      this.indicator = null;
    }

    _normalizeQuery(rawSearch) {
      if (!rawSearch) return "";
      try {
        const params = new URLSearchParams(rawSearch.startsWith("?") ? rawSearch.slice(1) : rawSearch);
        params.delete(PANE_QUERY_FLAG);
        const serialized = params.toString();
        return serialized ? `?${serialized}` : "";
      } catch (_) {
        return "";
      }
    }

    setIndicator(indicator) {
      this.indicator = indicator;
    }

    canUseZeroReloadDeck() {
      const proto = String(global.location.protocol || "");
      return (proto === "http:" || proto === "https:") && typeof global.history?.pushState === "function";
    }

    initDeck() {
      if (!this.canUseZeroReloadDeck()) {
        document.body.classList.add("rw-swipe-fallback");
        this._applyFallbackEntryTransition();
        return false;
      }

      const navPlaceholder = document.getElementById("navigation-placeholder");
      if (!navPlaceholder) {
        document.body.classList.add("rw-swipe-fallback");
        return false;
      }

      this.deckMode = true;
      document.documentElement.classList.add("rw-deck-host");

      // Wrap current page's live content (everything except nav, scripts, and swipe UI) into pane[currentIndex]
      const viewport = document.createElement("div");
      viewport.className = "rw-deck-viewport";

      const nativePane = document.createElement("div");
      nativePane.className = "rw-deck-pane rw-pane-native is-active";
      nativePane.setAttribute("data-page-index", String(this.pageState.currentIndex));

      const toMove = [];
      Array.from(document.body.children).forEach((child) => {
        if (child === navPlaceholder) return;
        if (child.tagName === "SCRIPT") return;
        if (child.classList.contains("modal") || child.classList.contains("offcanvas")) return;
        if (child.classList.contains("rw-dot-bar") || child.classList.contains("rw-swipe-hint")) return;
        toMove.push(child);
      });
      toMove.forEach((node) => nativePane.appendChild(node));

      viewport.appendChild(nativePane);
      navPlaceholder.insertAdjacentElement("afterend", viewport);

      this.viewportEl = viewport;
      this.panes.set(this.pageState.currentIndex, nativePane);
      this.paneQueries.set(this.pageState.currentIndex, this._normalizeQuery(global.location.search));

      this._syncNavHeight(navPlaceholder);
      this._observeNavMount(navPlaceholder);
      this._interceptManagedLinks(document);
      this._bindHistoryPopstate();

      // Seed current history state so Back/Forward always knows the exact index
      try {
        global.history.replaceState(
          { rwPageIndex: this.pageState.currentIndex },
          "",
          global.location.href
        );
      } catch (_) {}

      return true;
    }

    _syncNavHeight(navPlaceholder) {
      const update = () => {
        const h = navPlaceholder.getBoundingClientRect().height;
        if (h > 0) {
          document.documentElement.style.setProperty("--rw-nav-h", `${Math.round(h)}px`);
        }
      };
      update();
      if (typeof ResizeObserver === "function") {
        new ResizeObserver(update).observe(navPlaceholder);
      }
      global.addEventListener("resize", update, { passive: true });
    }

    _observeNavMount(navPlaceholder) {
      if (typeof MutationObserver !== "function") return;
      const obs = new MutationObserver(() => {
        const cur = this.pageState.getCurrentPage();
        if (cur) this._syncNavbarActive(cur.path);
      });
      obs.observe(navPlaceholder, { childList: true });
    }

    _getOrCreatePane(index, customQuery) {
      let pane = this.panes.get(index);
      const page = this.pageState.pages[index];
      const hasExplicitQuery = typeof customQuery === "string";
      const normalizedQuery = hasExplicitQuery ? this._normalizeQuery(customQuery) : "";
      const buildPaneSrc = (q) => (q ? `${page.path}${q}&${PANE_QUERY_FLAG}=1` : `${page.path}?${PANE_QUERY_FLAG}=1`);

      if (!pane) {
        pane = document.createElement("div");
        pane.className = "rw-deck-pane";
        pane.setAttribute("data-page-index", String(index));

        const iframe = document.createElement("iframe");
        iframe.className = "rw-pane-frame";
        iframe.src = buildPaneSrc(normalizedQuery);
        iframe.title = page.label;
        iframe.setAttribute("loading", "eager");
        iframe.setAttribute("allow", "camera; web-share; clipboard-write");
        pane.appendChild(iframe);

        this.viewportEl.appendChild(pane);
        this.panes.set(index, pane);
        this.paneQueries.set(index, normalizedQuery);
      } else if (hasExplicitQuery && (this.paneQueries.get(index) || "") !== normalizedQuery) {
        const targetSrc = buildPaneSrc(normalizedQuery);
        const iframe = pane.querySelector("iframe.rw-pane-frame");
        if (iframe) {
          iframe.src = targetSrc;
        } else {
          pane.innerHTML = "";
          pane.classList.remove("rw-pane-native");
          const newFrame = document.createElement("iframe");
          newFrame.className = "rw-pane-frame";
          newFrame.src = targetSrc;
          newFrame.title = page.label;
          newFrame.setAttribute("allow", "camera; web-share; clipboard-write");
          pane.appendChild(newFrame);
        }
        this.paneQueries.set(index, normalizedQuery);
      }

      return pane;
    }

    _syncNavbarActive(pagePath) {
      const navPlaceholder = document.getElementById("navigation-placeholder");
      if (!navPlaceholder) return;

      navPlaceholder.querySelectorAll("a.nav-link").forEach((link) => {
        const href = link.getAttribute("href") || "";
        const match = this.pageState.getSlug(href) === this.pageState.getSlug(pagePath);
        link.classList.toggle("active", match);
        link.classList.toggle("fw-semibold", match);
        if (match) {
          link.setAttribute("aria-current", "page");
        } else {
          link.removeAttribute("aria-current");
        }
      });

      // Collapse mobile hamburger drawer after selecting a page
      const collapseEl = navPlaceholder.querySelector("#mainNavbar.show");
      if (collapseEl && global.bootstrap && global.bootstrap.Collapse) {
        const inst = global.bootstrap.Collapse.getOrCreateInstance(collapseEl, { toggle: false });
        inst.hide();
      }
    }

    _interceptManagedLinks(rootDoc) {
      rootDoc.addEventListener("click", (e) => {
        const anchor = e.target instanceof Element ? e.target.closest("a[href]") : null;
        if (!anchor) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (anchor.getAttribute("target") === "_blank" || anchor.hasAttribute("download")) return;

        const rawHref = anchor.getAttribute("href") || "";
        if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) return;

        let resolvedUrl;
        try {
          resolvedUrl = new URL(rawHref, global.location.href);
        } catch (_) {
          return;
        }
        if (resolvedUrl.origin !== global.location.origin) return;

        const targetIdx = this.pageState.resolveIndex(resolvedUrl.pathname);
        if (targetIdx < 0) return;

        const targetQuery = this._normalizeQuery(resolvedUrl.search);
        const currentQuery = this.paneQueries.get(this.pageState.currentIndex) || "";

        if (targetIdx === this.pageState.currentIndex) {
          e.preventDefault();
          if (targetQuery === currentQuery) {
            this._syncNavbarActive(this.pageState.pages[targetIdx].path);
            return;
          }
          this.goTo(targetIdx, { direction: "left", query: targetQuery, pushHistory: true });
          return;
        }

        e.preventDefault();
        const dir = targetIdx >= this.pageState.currentIndex ? "left" : "right";
        this.goTo(targetIdx, {
          direction: dir,
          query: targetQuery ? targetQuery : undefined,
          pushHistory: true
        });
      });
    }

    _bindHistoryPopstate() {
      global.addEventListener("popstate", (e) => {
        const stateIdx = e.state && typeof e.state.rwPageIndex === "number"
          ? e.state.rwPageIndex
          : this.pageState.resolveIndex(global.location.pathname);
        if (stateIdx < 0) return;
        const targetQuery = this._normalizeQuery(global.location.search);
        const currentPaneQuery = this.paneQueries.get(this.pageState.currentIndex) || "";
        if (stateIdx === this.pageState.currentIndex && targetQuery === currentPaneQuery) return;
        const dir = stateIdx > this.pageState.currentIndex ? "left" : "right";
        this.goTo(stateIdx, {
          direction: dir,
          query: targetQuery,
          pushHistory: false
        });
      });
    }

    _applyFallbackEntryTransition() {
      try {
        const raw = sessionStorage.getItem(TRANSITION_KEY);
        if (!raw) return;
        sessionStorage.removeItem(TRANSITION_KEY);
        const info = JSON.parse(raw);
        if (!info || Date.now() - Number(info.ts || 0) > 3000) return;
        const cls = info.dir === "left" ? "rw-swipe-enter-left" : "rw-swipe-enter-right";
        document.documentElement.classList.add(cls);
        setTimeout(() => document.documentElement.classList.remove(cls), 280);
      } catch (_) {}
    }

    canNavigateNow() {
      const now = Date.now();
      if (this.isAnimating) return false;
      if (now - this.lastNavAt < this.config.cooldownMs) return false;
      return true;
    }

    goTo(targetIndex, options) {
      const opts = options || {};
      const total = this.pageState.getTotal();
      if (targetIndex < 0 || targetIndex >= total) return false;
      const hasExplicitQuery = typeof opts.query === "string";
      const normalizedQuery = hasExplicitQuery ? this._normalizeQuery(opts.query) : undefined;
      const currentPaneQuery = this.paneQueries.get(targetIndex) || "";
      const hasQueryChange = hasExplicitQuery && normalizedQuery !== currentPaneQuery;
      if (targetIndex === this.pageState.currentIndex && !hasQueryChange) return false;
      if (!this.canNavigateNow()) return false;

      const direction = opts.direction || (targetIndex > this.pageState.currentIndex ? "left" : "right");
      const targetPage = this.pageState.pages[targetIndex];
      const pushHistory = opts.pushHistory !== false;

      this.isAnimating = true;
      this.lastNavAt = Date.now();

      // Fallback MPA mode (e.g. file://)
      if (!this.deckMode) {
        const current = this.pageState.getCurrentPage();
        if (current) FormStateStore.save(current.path);
        try {
          sessionStorage.setItem(TRANSITION_KEY, JSON.stringify({ dir: direction, ts: Date.now() }));
        } catch (_) {}
        const dest = `${targetPage.path}${normalizedQuery || ""}`;
        global.location.assign(dest);
        return true;
      }

      // Zero-reload slide transition between live panes
      const fromIndex = this.pageState.currentIndex;
      const fromPane = this.panes.get(fromIndex);
      const toPane = this._getOrCreatePane(targetIndex, normalizedQuery);

      this.pageState.setIndex(targetIndex);
      if (this.indicator) this.indicator.sync();
      this._syncNavbarActive(targetPage.path);
      if (targetPage.title) document.title = targetPage.title;

      if (pushHistory) {
        try {
          const effectiveQuery = this.paneQueries.get(targetIndex) || "";
          const nextUrl = `${targetPage.path}${effectiveQuery}`;
          global.history.pushState({ rwPageIndex: targetIndex }, "", nextUrl);
        } catch (_) {}
      }

      const reduced =
        typeof global.matchMedia === "function" &&
        global.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (!fromPane || fromPane === toPane || reduced) {
        if (fromPane && fromPane !== toPane) {
          fromPane.classList.remove("is-active", "is-leaving", "is-entering", "is-animating");
          fromPane.style.transform = "";
          fromPane.style.opacity = "";
        }
        toPane.classList.remove("is-leaving", "is-entering", "is-animating");
        toPane.style.transform = "";
        toPane.style.opacity = "";
        toPane.classList.add("is-active");
        this.isAnimating = false;
        return true;
      }

      const startOffset = direction === "left" ? "100%" : "-100%";
      const endOffset = direction === "left" ? "-100%" : "100%";

      // 1. Place incoming pane at start position without animation
      toPane.classList.remove("is-active", "is-leaving", "is-animating");
      toPane.classList.add("is-entering");
      toPane.style.transform = `translate3d(${startOffset}, 0, 0)`;
      toPane.style.opacity = "0.92";

      fromPane.classList.remove("is-entering", "is-animating");
      fromPane.classList.add("is-leaving");
      fromPane.style.transform = "translate3d(0, 0, 0)";
      fromPane.style.opacity = "1";

      // Force reflow so browser registers start transform
      void toPane.offsetWidth;

      const startSlide = () => {
        fromPane.classList.add("is-animating");
        toPane.classList.add("is-animating");
        fromPane.style.transform = `translate3d(${endOffset}, 0, 0)`;
        fromPane.style.opacity = "0.75";
        toPane.style.transform = "translate3d(0, 0, 0)";
        toPane.style.opacity = "1";

        const finish = () => {
          fromPane.classList.remove("is-active", "is-leaving", "is-animating");
          fromPane.style.transform = "";
          fromPane.style.opacity = "";

          toPane.classList.remove("is-entering", "is-animating");
          toPane.style.transform = "";
          toPane.style.opacity = "";
          toPane.classList.add("is-active");

          this.isAnimating = false;
        };

        setTimeout(finish, this.config.transitionMs + 30);
      };

      if (typeof global.requestAnimationFrame === "function") {
        global.requestAnimationFrame(() => global.requestAnimationFrame(startSlide));
      } else {
        startSlide();
      }
      return true;
    }

    nextPage() {
      const nextIdx = this.pageState.getNextIndex();
      return this.goTo(nextIdx, { direction: "left", pushHistory: true });
    }

    previousPage() {
      const prevIdx = this.pageState.getPrevIndex();
      return this.goTo(prevIdx, { direction: "right", pushHistory: true });
    }
  }

  /* ------------------------------------------------------------------------
     Bootstrap — Supports both Host Shell and Embedded Same-Origin Panes
     ------------------------------------------------------------------------ */
  function initSwipeNavigation(options) {
    const opts = options || {};
    const config = Object.assign({}, DEFAULT_CONFIG, opts.config || {});
    const pageState = new PageState(opts.pages || DEFAULT_PAGES);

    if (!pageState.isManagedPage()) {
      return { enabled: false, pageState };
    }

    // Case A: Running inside an embedded real-page pane -> forward gestures & managed links to parent shell
    if (isEmbeddedPaneWindow()) {
      const getParentInst = () => {
        try {
          return global.parent && global.parent.RabbitSwipeNav && global.parent.RabbitSwipeNav.instance;
        } catch (_) {
          return null;
        }
      };

      // Prevent autofocus inside embedded pane (e.g. search_rabbits.html) from stealing mobile focus/keyboard on swipe
      try {
        if (document.activeElement && document.activeElement.tagName === "INPUT") {
          document.activeElement.blur();
        }
      } catch (_) {}

      const detector = new SwipeDetector(config, {
        onProgress({ absX, direction, ready }) {
          const parentInst = getParentInst();
          if (!parentInst || !parentInst.indicator) return;
          if (absX >= config.hintThresholdPx) {
            parentInst.indicator.showHint(direction, ready);
          } else {
            parentInst.indicator.hideHint();
          }
        },
        onCancel() {
          const parentInst = getParentInst();
          if (parentInst && parentInst.indicator) parentInst.indicator.hideHint();
        },
        onSwipe(direction) {
          const parentInst = getParentInst();
          if (!parentInst) return;
          if (parentInst.indicator) parentInst.indicator.hideHint();
          if (direction === "left") parentInst.navController.nextPage();
          else if (direction === "right") parentInst.navController.previousPage();
        }
      });
      detector.attach(document);

      // Forward managed page links inside embedded pane (e.g. "ไปหน้า Rabbit Profile" in search_rabbits.html)
      document.addEventListener("click", (e) => {
        const parentInst = getParentInst();
        if (!parentInst) return;
        const anchor = e.target instanceof Element ? e.target.closest("a[href]") : null;
        if (!anchor) return;
        if (anchor.getAttribute("target") === "_blank" || anchor.hasAttribute("download")) return;
        const rawHref = anchor.getAttribute("href") || "";
        if (!rawHref || rawHref.startsWith("#")) return;
        let resolved;
        try {
          resolved = new URL(rawHref, global.location.href);
        } catch (_) {
          return;
        }
        if (resolved.origin !== global.location.origin) return;
        const targetIdx = parentInst.pageState.resolveIndex(resolved.pathname);
        if (targetIdx < 0) return;

        const targetQuery = parentInst.navController._normalizeQuery(resolved.search);
        const currentQuery = parentInst.navController.paneQueries.get(parentInst.pageState.currentIndex) || "";

        // Forward both cross-page links (e.g. search_rabbits -> rabbit.html?id=...)
        // and same-page query changes (e.g. rabbit.html?id=... -> rabbit.html) to keep ?rw_pane=1 & URL synced
        if (targetIdx !== parentInst.pageState.currentIndex || targetQuery !== currentQuery) {
          e.preventDefault();
          const dir = targetIdx >= parentInst.pageState.currentIndex ? "left" : "right";
          parentInst.navController.goTo(targetIdx, {
            direction: dir,
            query: targetIdx === parentInst.pageState.currentIndex ? targetQuery : (targetQuery ? targetQuery : undefined),
            pushHistory: true
          });
        }
      });

      return { enabled: true, embedded: true, pageState, detector };
    }

    // Case B: Top-level Host Window
    const current = pageState.getCurrentPage();
    let fromSwipe = false;
    try {
      fromSwipe = Boolean(sessionStorage.getItem(TRANSITION_KEY));
    } catch (_) {}

    const navController = new NavigationController(pageState, config);
    const inDeck = navController.initDeck();
    if (!inDeck && fromSwipe) {
      // Only restore sessionStorage form state in file:// MPA fallback when arriving from a swipe transition
      FormStateStore.restore(current.path);
    }

    const indicator = new SwipeUIIndicator(pageState, (targetIdx) => {
      if (targetIdx === pageState.currentIndex) return;
      const dir = targetIdx > pageState.currentIndex ? "left" : "right";
      navController.goTo(targetIdx, { direction: dir, pushHistory: true });
    });
    indicator.mount();
    navController.setIndicator(indicator);

    const detector = new SwipeDetector(config, {
      onProgress({ absX, direction, ready }) {
        if (absX >= config.hintThresholdPx) {
          indicator.showHint(direction, ready);
        } else {
          indicator.hideHint();
        }
      },
      onCancel() {
        indicator.hideHint();
      },
      onSwipe(direction) {
        indicator.hideHint();
        if (direction === "left") {
          navController.nextPage();
        } else if (direction === "right") {
          navController.previousPage();
        }
      }
    });
    detector.attach(document);

    document.addEventListener("input", () => {
      const cur = pageState.getCurrentPage();
      if (cur) FormStateStore.save(cur.path);
    }, { passive: true });

    return {
      enabled: true,
      embedded: false,
      config,
      pageState,
      detector,
      navController,
      indicator,
      nextPage: () => navController.nextPage(),
      previousPage: () => navController.previousPage(),
      goTo: (idx) => navController.goTo(idx)
    };
  }

  global.RabbitSwipeNav = {
    DEFAULT_PAGES,
    DEFAULT_CONFIG,
    PageState,
    FormStateStore,
    SwipeDetector,
    NavigationController,
    SwipeUIIndicator,
    init: initSwipeNavigation
  };

  if (typeof document !== "undefined" && !global.__RW_DISABLE_AUTO_SWIPE_INIT__) {
    if (isEmbeddedPaneWindow()) {
      // Attach immediately in embedded panes so swipes work even before external scripts finish loading
      global.RabbitSwipeNav.instance = initSwipeNavigation();
    } else if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        global.RabbitSwipeNav.instance = initSwipeNavigation();
      });
    } else {
      global.RabbitSwipeNav.instance = initSwipeNavigation();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
