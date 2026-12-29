import { useEffect } from "react";

/**
 * Coordinates smooth GPU-composited scroll progress, subtle hero parallax,
 * and snappy staggered reveal animations across marketing pages (.wo-pg).
 */
export function useMarketingScroll(resetScroll = false) {
  useEffect(() => {
    if (resetScroll) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }

    const page = document.querySelector<HTMLElement>(".wo-pg");
    if (!page) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const progressBar = page.querySelector<HTMLElement>(".wo-scroll-progress__bar");

    // Reveal targets below the fold; hero elements use immediate mount choreography.
    const hero = page.querySelector<HTMLElement>(".wo-scn.s-dawn");
    const allTargets = Array.from(
      page.querySelectorAll<HTMLElement>(
        ".wo-say, .wo-stage .wo-win, .wo-ph, .wo-tblw, .wo-faq, .wo-spec, .wo-role-win, .wo-fin"
      )
    );

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === "undefined" || reducedMotion) {
      allTargets.forEach((el) => el.classList.add("is-in"));
    } else {
      page.classList.add("has-rv");
      io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-in");
              io?.unobserve(entry.target);
            }
          }
        },
        { rootMargin: "0px 0px -4% 0px", threshold: 0.03 }
      );

      for (const el of allTargets) {
        if (hero && hero.contains(el)) {
          el.classList.add("is-in");
        } else {
          io.observe(el);
        }
      }
    }

    // Single rAF-throttled passive scroll handler for progress bar & subtle hero parallax.
    let rafId = 0;
    const updateScroll = () => {
      rafId = 0;
      const y = window.scrollY || window.pageYOffset || 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, y / maxScroll));

      if (progressBar) {
        progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }

      page.classList.toggle("is-scrolled", y > 36);

      if (!reducedMotion && window.innerWidth > 900) {
        const vh = Math.max(1, window.innerHeight);
        if (y <= vh * 1.25) {
          const heroP = Math.min(1, Math.max(0, y / vh));
          page.style.setProperty("--wo-hero-p", heroP.toFixed(4));
        }
      } else {
        page.style.setProperty("--wo-hero-p", "0");
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScroll);
      }
    };

    updateScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    return () => {
      if (io) io.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [resetScroll]);
}
