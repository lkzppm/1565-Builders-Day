import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { applyTheme } from "@/lib/theme";
import { ThemeToggle } from "./theme-toggle";

afterEach(() => {
  localStorage.clear();
  applyTheme(null);
});

test("the switch is named for what it does and flips the theme, by pointer and by Space", async () => {
  const user = userEvent.setup();
  render(<ThemeToggle />);
  const toggle = screen.getByRole("switch", { name: "Dark theme" });
  expect(toggle).toBeChecked();

  await user.click(toggle);
  expect(toggle).not.toBeChecked();
  expect(document.documentElement.dataset.theme).toBe("light");

  toggle.focus();
  await user.keyboard(" ");
  expect(toggle).toBeChecked();
  expect(document.documentElement.dataset.theme).toBe("dark");
});
