"use client";

import { useServerInsertedHTML } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { applyTheme, storedTheme, THEME_SCRIPT } from "@/lib/theme";

// Puts the saved theme on <html> before the first paint. useServerInsertedHTML writes the script
// once, in the initial document, without React's warning for rendered <script> tags.
export function ThemeScript() {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    // biome-ignore lint/security/noDangerouslySetInnerHtml: a constant, written by us
    return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
  });
  // In development React's remount clears attributes on <html>; this puts the theme back.
  useLayoutEffect(() => applyTheme(storedTheme()), []);
  return null;
}
