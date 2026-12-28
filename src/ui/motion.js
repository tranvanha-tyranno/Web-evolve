import { $ } from "./dom.js";
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const easing = "cubic-bezier(.2,.78,.2,1)";
const active = (selector) => $(selector + ' [aria-current="page"]');
const tabs = [".phase-nav"];

// Animate the indicator from its old screen position to the new tab without moving the hit target.
function slideIndicator(selector, old) {
  const next = active(selector);
  if (!old || !next) return;
  const rect = next.getBoundingClientRect();
  if (!rect.width || Math.abs(old.y - rect.y) > 8 || old.x === rect.x) return;
  const indicator = document.createElement("i");
  indicator.className = "moving-indicator";
  next.append(indicator);
  const animation = indicator.animate(
    [
      {
        transform: `translateX(${old.x - rect.x}px) scaleX(${old.width / rect.width})`,
      },
      { transform: "none" },
    ],
    { duration: 360, easing },
  );
  animation.onfinish = () => indicator.remove();
}
export function createMotion() {
  let previous,
    positions = [];
  function before() {
    positions = tabs.map((k) => {
      const moving = $(k + " .moving-indicator");
      const rect = active(k)?.getBoundingClientRect();
      if (!moving || !rect) return rect;
      const { x, width } = moving.getBoundingClientRect();
      moving.remove();
      return { x, width, y: rect.y };
    });
  }
  function after(app) {
    const next = {
      patient: app.patient.id,
      tab: app.tab,
      sub: app.sub,
      phase: app.currentPhase()?.id,
      report: app.reportId,
    };
    const old = previous;
    previous = next;
    if (reduce.matches || !Element.prototype.animate) return;
    const newPatient = next.patient !== old?.patient;
    if (!newPatient && Object.keys(next).every((key) => next[key] === old[key]))
      return;
    tabs.forEach((k, i) => slideIndicator(k, positions[i]));
    if (newPatient) {
      $(".portrait").animate(
        [
          { opacity: 0, transform: "scale(.75) rotate(-6deg)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 470, easing },
      );
      $(".identity").animate(
        [
          { opacity: 0, transform: "translateX(-12px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 420, easing },
      );
    }
    const items = document.querySelectorAll("#view > *, #content > .phasebar");
    items.forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 180,
          delay: Math.min(i, 3) * 18,
          easing,
          fill: "backwards",
        },
      );
    });
  }
  return { before, after };
}

// Expand the new palette from the theme button. No delayed application state updates.
export function revealTheme(apply) {
  if (reduce.matches || !document.startViewTransition) return apply();
  const rect = $("#theme").getBoundingClientRect();
  const x = rect.left + rect.width / 2,
    y = rect.top + rect.height / 2;
  const radius = Math.hypot(
    Math.max(x, innerWidth - x),
    Math.max(y, innerHeight - y),
  );
  const transition = document.startViewTransition(apply);
  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0 at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        { duration: 490, easing, pseudoElement: "::view-transition-new(root)" },
      );
    })
    .catch(() => {});
}
