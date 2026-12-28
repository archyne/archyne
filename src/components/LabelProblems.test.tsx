import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { explainWarnings } from "../labelFaults";
import { FormattedLabelField } from "./FormattedLabelField";
import { Label } from "./Label";

afterEach(cleanup);

function Field({ label: first }: { label: string }) {
  const [label, setLabel] = useState(first);
  return (
    <>
      <FormattedLabelField
        label={label}
        markdown={false}
        multiline
        onChange={(patch) => patch.label !== undefined && setLabel(patch.label)}
      />
      <pre>{label}</pre>
    </>
  );
}
const written = () => document.querySelector("pre")!.textContent;

describe("a mistake in a label", () => {
  it("is said under its field, and put right from there", async () => {
    render(<Field label="fa:fa-usr Me $$\fraz{a}{b}$$" />);
    fireEvent.click(await screen.findByRole("button", { name: "Use fa:fa-user" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use \\frac" }));
    expect(written()).toBe("fa:fa-user Me $$\\frac{a}{b}$$");
    await waitFor(() => expect(screen.getByRole("status").children).toHaveLength(0));
  });

  it("is marked where it is, and what is right is not", async () => {
    const { container } = render(<Label text="fa:fa-usr fa:fa-user $$x^$$ $$y$$" />);
    await waitFor(() => expect(container.querySelectorAll(".label-wrong")).toHaveLength(2));
    expect(screen.getByRole("img", { name: /no icon called fa:fa-usr/ })).toBeTruthy();
    expect(screen.getByTitle("Something is missing after ^.").textContent).toBe("$$x^$$");
  });

  it("is explained by the preview, with its line", async () => {
    const code = 'flowchart LR\n a["$$\\fraz$$"]\n';
    expect(await explainWarnings([{ code: "MATH_ERROR", message: "" }], code)).toBe(
      "Line 2, $$\\fraz$$: There is no command called \\fraz. Did you mean \\frac?",
    );
    // A link refused, a setting ignored: not about the picture's formulas.
    expect(await explainWarnings([{ code: "URL_REFUSED", message: "no" }], code)).toBe("");
    // One Mermaid cannot read and KaTeX can is Mermaid's to say.
    expect(
      await explainWarnings(
        [{ code: "MATH_ERROR", message: "not here" }],
        "flowchart LR\n a\n",
      ),
    ).toBe("not here");
  });
});

describe("the button that inserts an icon", () => {
  const pick = async (query: string, name: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Insert icon…" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Search icons" }), {
      target: { value: query },
    });
    fireEvent.click(await screen.findByRole("button", { name }));
  };

  it("puts it before the words, or where the caret was", async () => {
    render(<Field label="Me and you" />);
    await pick("github", "fab:fa-github");
    expect(written()).toBe("fab:fa-github Me and you");
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Label" });
    field.setSelectionRange(24, 24);
    fireEvent.select(field);
    await pick("home", "fa:fa-house");
    expect(written()).toBe("fab:fa-github Me and you fa:fa-house ");
  });
});
