import { afterEach, describe, expect, test } from "vitest";
import { applyTheme, resolvedTheme, setTheme, storedTheme, THEME_STORAGE_KEY } from "./theme";

afterEach(() => {
  localStorage.clear();
  applyTheme(null);
});

describe("theme", () => {
  test("follows the device until someone chooses", () => {
    expect(storedTheme()).toBeNull();
    expect(resolvedTheme()).toBe("dark");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  test("a choice is stored and pinned on <html>", () => {
    setTheme("light", { x: 10, y: 10 });
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(resolvedTheme()).toBe("light");
  });

  test("ignores a stored value that isn't a theme", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "sepia");
    expect(storedTheme()).toBeNull();
  });
});
