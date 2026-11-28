import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { describe, expect, test, vi } from "vitest";
import { Button, ButtonLink, buttonClass } from "./button";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("buttonClass", () => {
  test("ranks by variant and size", () => {
    expect(buttonClass()).toBe("btn btn-primary btn-md");
    expect(buttonClass({ variant: "glow", size: "lg", iconOnly: true }, "x")).toBe(
      "btn btn-glow btn-lg btn-icon x",
    );
  });
});

describe("Button", () => {
  test("is a button named by its text, with the shine only on glow", () => {
    const { container } = render(<Button variant="glow">Open the kit</Button>);
    expect(screen.getByRole("button", { name: "Open the kit" })).toHaveClass("btn-glow");
    expect(container.querySelector(".btn-shine")).not.toBeNull();
    render(<Button variant="secondary">Plain</Button>);
    expect(screen.getByRole("button", { name: "Plain" }).querySelector(".btn-shine")).toBeNull();
  });

  test("stays pending while its press handler's Promise runs", async () => {
    let finish = () => {};
    render(
      <Button onClick={() => new Promise<void>((resolve) => (finish = resolve))}>Save</Button>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("data-pending");
    await act(async () => finish());
    expect(button).not.toHaveAttribute("data-pending");
  });
});

describe("ButtonLink", () => {
  test("is a link with the same look and an arrow", () => {
    render(
      <ButtonLink href="/kit" variant="secondary" arrow>
        Kit
      </ButtonLink>,
    );
    const link = screen.getByRole("link", { name: "Kit" });
    expect(link).toHaveAttribute("href", "/kit");
    expect(link).toHaveClass("btn", "btn-secondary");
    expect(link.querySelector(".btn-arrow")).not.toBeNull();
  });
});
