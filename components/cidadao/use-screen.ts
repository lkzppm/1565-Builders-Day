"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

// Below 60rem (the analyst's cut too) the Civil screen is a phone: the bars on top and everything
// else in a bottom sheet (spec/07-celular.md).
const PHONE = "(max-width: 59.99rem)";

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True on a phone-sized screen; null on the server and at hydration, when it cannot be known. */
export function usePhone(): boolean | null {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => null,
  );
}

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  window.visualViewport?.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("resize", onChange);
    window.visualViewport?.removeEventListener("resize", onChange);
  };
}

/** The window's height in CSS pixels; 0 until hydrated. */
export function useWindowHeight(): number {
  return useSyncExternalStore(
    subscribeResize,
    () => window.innerHeight,
    () => 0,
  );
}

/**
 * The height of what is actually visible: with a phone's keyboard up it is the part above the
 * keyboard, which no media query sees. 0 until hydrated.
 */
export function useVisibleHeight(): number {
  return useSyncExternalStore(
    subscribeResize,
    () => Math.round(window.visualViewport?.height ?? window.innerHeight),
    () => 0,
  );
}

/** env(safe-area-inset-bottom) and the root font size, in CSS pixels, for sizes computed in code. */
export function useScreenUnits(): { safeBottom: number; rem: number } {
  const [units, setUnits] = useState({ safeBottom: 0, rem: 16 });
  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;bottom:0;left:0;width:0;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none";
    document.body.appendChild(probe);
    const read = () => {
      const safeBottom = probe.offsetHeight;
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setUnits((current) =>
        current.safeBottom === safeBottom && current.rem === rem ? current : { safeBottom, rem },
      );
    };
    read();
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("resize", read);
      probe.remove();
    };
  }, []);
  return units;
}
