const navigation = document.querySelector("[data-section-nav]");
const sectionLinks = Array.from(
  document.querySelectorAll("[data-section-nav] a[href^='#']"),
  (link) => ({ link, section: document.getElementById(link.hash.slice(1)) }),
).filter(({ section }) => section);

const hero = document.getElementById("profile");
const heroGrid = document.querySelector("[data-hero-grid]");
const heroStageSlot = document.querySelector("[data-hero-stage-slot]");
const heroStage = document.querySelector("[data-hero-stage]");
const heroImage = hero?.querySelector(".portrait img");
const scenes = document.querySelectorAll("[data-scene]");
const scrollProgress = document.querySelector("[data-scroll-progress]");
const revealItems = document.querySelectorAll("[data-reveal]");
const pendingReveals = new Set(revealItems);
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const pressableLinks = document.querySelectorAll("[data-section-nav] a, .activity-card, .contact-link");

let activeLink;
let updatePending = false;
let revealObserver;
let revealBottomMargin;
let stageZoomStart = null;

function clampProgress(progress) {
  return Math.max(0, Math.min(1, progress));
}

function getVisibleViewportHeight(viewportHeight) {
  const fixedNavigation = [navigation, navigation?.closest("header")]
    .find((element) => element && getComputedStyle(element).position === "fixed");

  if (!fixedNavigation) return viewportHeight;

  const { top } = fixedNavigation.getBoundingClientRect();
  return top > viewportHeight / 2 ? Math.min(top, viewportHeight) : viewportHeight;
}

function startStageZoom() {
  if (stageZoomStart) return;
  if (!heroStageSlot || !heroStage || !hero?.classList.contains("is-portrait-ready") || motionPreference.matches) return;

  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = getVisibleViewportHeight(window.innerHeight);
  const rect = heroStage.getBoundingClientRect();
  const imageRect = heroImage.getBoundingClientRect();
  const padding = 16;
  const imageCenterY = window.innerHeight / 2;
  const availableImageHeight = 2 * (Math.min(imageCenterY, viewportHeight - imageCenterY) - padding);

  if (rect.width <= 0 || rect.height <= 0 || imageRect.width <= 0 || imageRect.height <= 0) return;
  if (viewportWidth <= 2 * padding || availableImageHeight <= 0) return;

  const imageRatio = imageRect.width / imageRect.height;
  const geometry = {
    "--stage-start-width": viewportWidth,
    "--stage-start-height": viewportHeight,
    "--stage-rest-left": rect.left,
    "--stage-rest-top": rect.top,
    "--stage-rest-width": rect.width,
    "--stage-rest-height": rect.height,
    "--stage-start-image-width": Math.min(viewportWidth - 2 * padding, availableImageHeight * imageRatio),
    "--stage-rest-image-width": imageRect.width,
    "--stage-start-image-y": imageCenterY - viewportHeight / 2,
  };

  for (const [property, value] of Object.entries(geometry)) {
    heroStage.style.setProperty(property, `${value}px`);
  }
  heroStageSlot.style.setProperty("--stage-slot-height", `${rect.height}px`);
  stageZoomStart = { scrollTop: window.scrollY, geometry };
  hero.classList.add("is-stage-zooming");
}

function stopStageZoom() {
  if (!stageZoomStart) return;

  hero.classList.remove("is-stage-zooming");
  heroStageSlot.style.removeProperty("--stage-slot-height");
  for (const property of Object.keys(stageZoomStart.geometry)) {
    heroStage.style.removeProperty(property);
  }
  stageZoomStart = null;
}

function updateNavigation(viewportHeight, scrollTop, scrollEnd) {
  if (sectionLinks.length === 0) return;

  const marker = Math.min(viewportHeight / 2, Math.max(120, viewportHeight * 0.28));
  let current = sectionLinks[0];

  if (scrollEnd <= 1) {
    current = sectionLinks.find(({ link }) => link.hash === window.location.hash) ?? current;
  } else if (scrollTop >= scrollEnd - 1) {
    current = sectionLinks.at(-1);

    // Two anchors can land at the same scroll position near the end of the page.
    const target = sectionLinks.find(({ link }) => link.hash === window.location.hash);
    if (target) {
      const top = target.section.getBoundingClientRect().top;
      const margin = parseFloat(getComputedStyle(target.section).scrollMarginTop);
      if (top > margin + 1 && top < viewportHeight) current = target;
    }
  } else {
    for (const item of sectionLinks) {
      if (item.section.getBoundingClientRect().top > marker) break;
      current = item;
    }
  }

  if (current.link === activeLink) return;
  activeLink = current.link;

  for (const { link } of sectionLinks) {
    if (link === activeLink) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function updateScrollMotion(visibleHeight) {
  if (motionPreference.matches) return;

  const heroRect = hero?.getBoundingClientRect();
  const sceneRects = Array.from(scenes, (scene) => scene.getBoundingClientRect());

  if (heroRect) {
    const progress = clampProgress(-heroRect.top / Math.max(1, heroRect.height));
    hero.style.setProperty("--hero-progress", String(progress));
    heroGrid?.style.setProperty("--grid-offset-y", `${progress * 56}px`);
    heroStage?.style.setProperty("--portrait-offset-y", `${progress * -28}px`);
  }

  scenes.forEach((scene, index) => {
    const { top, height } = sceneRects[index];
    const progress = clampProgress((visibleHeight - top) / (visibleHeight + height));
    scene.style.setProperty("--scene-progress", String(progress));
  });
}

function updateRevealObserver(bottomInset) {
  if (pendingReveals.size === 0 || !("IntersectionObserver" in window)) return;

  const bottomMargin = Math.round(24 - bottomInset);
  if (bottomMargin === revealBottomMargin) return;

  revealBottomMargin = bottomMargin;
  revealObserver?.disconnect();

  const observer = new IntersectionObserver((entries) => {
    if (observer !== revealObserver) return;
    let delay = 0;

    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting || !pendingReveals.delete(target)) continue;
      observer.unobserve(target);

      if (motionPreference.matches || target.matches(":focus-within")) continue;

      target.style.setProperty("--reveal-delay", `${delay}ms`);
      target.classList.add("is-revealed");
      delay += 80;
    }
  }, { rootMargin: `24px 0px ${bottomMargin}px` });

  revealObserver = observer;
  for (const item of pendingReveals) observer.observe(item);
}

function scheduleUpdate() {
  if (updatePending) return;
  updatePending = true;

  window.requestAnimationFrame(() => {
    updatePending = false;

    const viewportHeight = window.innerHeight;
    const visibleHeight = getVisibleViewportHeight(viewportHeight);
    const scrollTop = window.scrollY;
    const scrollEnd = document.documentElement.scrollHeight - viewportHeight;
    const progress = scrollEnd > 0 ? clampProgress(scrollTop / scrollEnd) : 0;

    if (stageZoomStart && Math.abs(scrollTop - stageZoomStart.scrollTop) >= 12) {
      stopStageZoom();
    }

    updateNavigation(visibleHeight, scrollTop, scrollEnd);
    updateScrollMotion(visibleHeight);
    updateRevealObserver(viewportHeight - visibleHeight);
    scrollProgress?.style.setProperty("--scroll-progress", String(progress));
  });
}

function updateMotionPreference() {
  if (motionPreference.matches) {
    stopStageZoom();
    hero?.classList.remove("is-intro-playing");
    hero?.style.removeProperty("--hero-progress");
    heroGrid?.style.removeProperty("--grid-offset-y");
    heroStage?.style.removeProperty("--portrait-offset-y");

    for (const scene of scenes) scene.style.removeProperty("--scene-progress");

    for (const item of revealItems) {
      item.classList.remove("is-revealed");
      item.style.removeProperty("--reveal-delay");
    }
  }

  scheduleUpdate();
}

function updatePortraitReadiness() {
  const newlyReady = heroImage?.complete && heroImage.naturalWidth > 0 && !hero.classList.contains("is-portrait-ready");
  if (newlyReady) hero.classList.add("is-portrait-ready");

  updateMotionPreference();

  if (newlyReady) {
    window.requestAnimationFrame(() => {
      const hash = window.location.hash;
      const atProfile = hash === "#profile" && hero.getBoundingClientRect().top >= -12;
      if ((!hash && window.scrollY < 12) || atProfile) startStageZoom();
    });
  }
}

heroStage?.addEventListener("animationend", (event) => {
  if (event.target === heroStage && event.animationName === "stage-pullback") stopStageZoom();
});

heroImage?.addEventListener("load", updatePortraitReadiness, { once: true });
motionPreference.addEventListener("change", updateMotionPreference);
window.addEventListener("scroll", scheduleUpdate, { passive: true });
window.addEventListener("pointerdown", stopStageZoom, { passive: true });
window.addEventListener("focusin", stopStageZoom);
window.addEventListener("resize", () => {
  stopStageZoom();
  scheduleUpdate();
});
window.addEventListener("hashchange", scheduleUpdate);
window.addEventListener("pageshow", scheduleUpdate);
updatePortraitReadiness();

function clearTouchPress(event) {
  event.currentTarget.classList.remove("is-pressed");
}

for (const link of pressableLinks) {
  link.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" && !motionPreference.matches) {
      link.classList.add("is-pressed");
    }
  });

  link.addEventListener("pointerup", clearTouchPress);
  link.addEventListener("pointercancel", clearTouchPress);
  link.addEventListener("lostpointercapture", clearTouchPress);
}
