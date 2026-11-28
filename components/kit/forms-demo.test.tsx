import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createAgent } from "@ui-sdk/react/agent";
import { expect, test } from "vitest";
import { FormsDemo } from "./forms-demo";

const agent = createAgent();

test("an agent can find and change every control", async () => {
  render(<FormsDemo />);
  const components = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== "more");
  for (const entry of components) {
    expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  }
  const labels = components.map((entry) => entry.label);
  for (const label of [
    "Team name",
    "Captain's email",
    "Track",
    "Team size",
    "Experience",
    "Pair us with a mentor",
    "Public repository",
  ]) {
    expect(labels, `${label} is missing from the snapshot`).toContain(label);
  }

  const result = await agent.act({
    steps: [
      { ref: "Team name", action: "setValue", args: ["Night Owls"] },
      { ref: "Captain's email", action: "setValue", args: ["ada@example.com"] },
      { ref: "Track", action: "setValue", args: ["Climate"] },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>("Team name").value).toBe("Night Owls");
  expect(screen.getByLabelText<HTMLInputElement>("Captain's email").value).toBe("ada@example.com");
});

test("submitting it empty shows the page's own errors", async () => {
  render(<FormsDemo />);
  await userEvent.click(screen.getAllByRole("button", { name: "Register team" })[0]);
  expect(await screen.findByText("Give your team a name.")).toBeInTheDocument();
  expect(screen.getByText("We need an email to reach you.")).toBeInTheDocument();
});
