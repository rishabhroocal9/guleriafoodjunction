import { animate, inView, scroll, stagger } from "motion";

const EASE_SNAPPY: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_UI: [number, number, number, number] = [0.25, 1, 0.5, 1];

let routeCleanups: Array<() => void> = [];
let globalInitialized = false;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function qAll(root: ParentNode, selector: string): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector));
}

function qOne(root: ParentNode, selector: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(selector);
}

function clearAfterFinish(
  controls: { finished: Promise<unknown> },
  els: HTMLElement[],
  clearTransform = true
): void {
  controls.finished
    .then(() => {
      for (const el of els) {
        el.style.willChange = "";
        el.style.opacity = "";
        if (clearTransform) {
          el.style.transform = "";
        }
      }
    })
    .catch(() => {
      // cancelled during route change
    });
}

function revealGroup(
  trigger: Element | null,
  targets: HTMLElement[],
  opts: { y?: number; duration?: number; staggerStep?: number; startDelay?: number } = {}
): void {
  if (!trigger || !targets.length || prefersReducedMotion()) return;
  const { y = 22, duration = 0.52, staggerStep = 0.06, startDelay = 0 } = opts;

  for (const el of targets) {
    el.style.opacity = "0";
    el.style.transform = `translate3d(0, ${y}px, 0)`;
    el.style.willChange = "transform, opacity";
  }

  let done = false;
  const stop = inView(
    trigger,
    () => {
      if (done) return;
      done = true;
      const controls = animate(
        targets,
        { opacity: [0, 1], y: [y, 0] },
        {
          duration,
          delay: targets.length > 1 ? stagger(staggerStep, { startDelay }) : startDelay,
          ease: EASE_SNAPPY,
        }
      );
      clearAfterFinish(controls, targets, true);
    },
    { margin: "0px 0px -36px 0px" as never, amount: "some" }
  );

  routeCleanups.push(stop);
}

export function resetRouteMotion(): void {
  for (const stop of routeCleanups) {
    try {
      stop();
    } catch {
      // ignore
    }
  }
  routeCleanups = [];
}

export function initGlobalMotion(): void {
  if (globalInitialized || prefersReducedMotion()) return;
  globalInitialized = true;

  const bar = document.getElementById("scroll-progress-bar");
  if (bar) {
    scroll(animate(bar, { scaleX: [0, 1] }, { ease: "linear" }));
  }
}

export function choreographRoute(page: HTMLElement, routeKey: string): void {
  resetRouteMotion();
  if (prefersReducedMotion()) return;

  animate(page, { opacity: [0.4, 1] }, { duration: 0.24, ease: EASE_UI });

  if (routeKey === "home") {
    const heroCopy = qAll(page, ".hero-kicker, .hero-title, .hero-sub, .hero-actions, .hero-highlights");
    if (heroCopy.length) {
      for (const el of heroCopy) {
        el.style.opacity = "0";
        el.style.transform = "translate3d(0, 18px, 0)";
      }
      const c = animate(
        heroCopy,
        { opacity: [0, 1], y: [18, 0] },
        { duration: 0.5, delay: stagger(0.06, { startDelay: 0.04 }), ease: EASE_SNAPPY }
      );
      clearAfterFinish(c, heroCopy, true);
    }

    const heroVisual = qOne(page, ".hero-visual-stack");
    if (heroVisual) {
      heroVisual.style.opacity = "0";
      heroVisual.style.transform = "translate3d(0, 20px, 0) scale(0.98)";
      const c = animate(
        heroVisual,
        { opacity: [0, 1], y: [20, 0], scale: [0.98, 1] },
        { duration: 0.62, delay: 0.1, ease: EASE_SNAPPY }
      );
      clearAfterFinish(c, [heroVisual], true);
    }

    const menuSec = qOne(page, ".menu-sec");
    if (menuSec) {
      revealGroup(menuSec, qAll(menuSec, ".food-card"), { y: 24, staggerStep: 0.05 });
    }

    const comboSec = qOne(page, ".combo-sec");
    if (comboSec) {
      revealGroup(comboSec, qAll(comboSec, ".combo-card"), { y: 26, staggerStep: 0.08 });
    }

    const chaiSplit = qOne(page, ".chai-spotlight");
    if (chaiSplit) {
      revealGroup(chaiSplit, qAll(chaiSplit, ".chai-spot-copy > *, .chai-spot-photo"), { y: 20, staggerStep: 0.07 });
    }

    const gallerySec = qOne(page, ".gallery-sec");
    if (gallerySec) {
      revealGroup(gallerySec, qAll(gallerySec, ".gallery-tile"), { y: 22, staggerStep: 0.05 });
    }

    const callBanner = qOne(page, ".call-banner");
    if (callBanner) {
      revealGroup(callBanner, qAll(callBanner, ".call-banner-inner > *"), { y: 18, staggerStep: 0.06 });
    }
  } else {
    const head = qAll(page, ".page-hero-inner > *");
    if (head.length) {
      for (const el of head) {
        el.style.opacity = "0";
        el.style.transform = "translate3d(0, 14px, 0)";
      }
      const c = animate(
        head,
        { opacity: [0, 1], y: [14, 0] },
        { duration: 0.42, delay: stagger(0.05), ease: EASE_SNAPPY }
      );
      clearAfterFinish(c, head, true);
    }

    const cards = qAll(page, ".food-card, .combo-card, .chai-list-row, .story-pillar, .pdp-card");
    if (cards.length) {
      revealGroup(page, cards.slice(0, 12), { y: 18, staggerStep: 0.045, duration: 0.45 });
    }
  }
}

export function animateDishFilterCards(container: HTMLElement): void {
  if (prefersReducedMotion()) return;
  const cards = qAll(container, ".food-card");
  if (!cards.length) return;
  for (const el of cards) {
    el.style.opacity = "0";
    el.style.transform = "translate3d(0, 14px, 0) scale(0.98)";
  }
  const c = animate(
    cards,
    { opacity: [0, 1], y: [14, 0], scale: [0.98, 1] },
    { duration: 0.36, delay: stagger(0.035), ease: EASE_SNAPPY }
  );
  clearAfterFinish(c, cards, true);
}

export function animateDrawerOpen(backdrop: HTMLElement, drawer: HTMLElement): void {
  if (prefersReducedMotion()) return;
  animate(backdrop, { opacity: [0, 1] }, { duration: 0.2, ease: EASE_UI });
  const slide = animate(drawer, { x: ["100%", "0%"] }, { duration: 0.34, ease: EASE_SNAPPY });
  clearAfterFinish(slide, [drawer], true);
}

export function animateDrawerClose(
  backdrop: HTMLElement,
  drawer: HTMLElement,
  onDone: () => void
): void {
  if (prefersReducedMotion()) {
    onDone();
    return;
  }
  animate(backdrop, { opacity: [1, 0] }, { duration: 0.18, ease: EASE_UI });
  const slide = animate(drawer, { x: ["0%", "100%"] }, { duration: 0.22, ease: EASE_UI });
  slide.finished
    .then(() => {
      backdrop.style.opacity = "";
      drawer.style.transform = "";
      onDone();
    })
    .catch(() => onDone());
}

export function animateMenuSheetOpen(sheet: HTMLElement): void {
  if (prefersReducedMotion()) return;
  animate(sheet, { opacity: [0, 1] }, { duration: 0.22, ease: EASE_UI });
}

export function animateMenuSheetClose(sheet: HTMLElement, onDone: () => void): void {
  if (prefersReducedMotion()) {
    onDone();
    return;
  }
  const fade = animate(sheet, { opacity: [1, 0] }, { duration: 0.18, ease: EASE_UI });
  fade.finished
    .then(() => {
      sheet.style.opacity = "";
      onDone();
    })
    .catch(() => onDone());
}

export function animateConfirmCard(card: HTMLElement): void {
  if (prefersReducedMotion()) return;
  const c = animate(
    card,
    { opacity: [0, 1], y: [14, 0], scale: [0.97, 1] },
    { duration: 0.4, ease: EASE_SNAPPY }
  );
  clearAfterFinish(c, [card], true);
}
