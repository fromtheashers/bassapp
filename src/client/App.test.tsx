import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { Site } from "./App";

const render = (path: string, signedIn: boolean, configured = true) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Site session={{ signedIn, configured }} onSignedIn={() => {}} onSignOut={() => {}} />
    </MemoryRouter>,
  );

describe("Site", () => {
  it.each(["/", "/add", "/songs/abc", "/songs/abc/edit", "/nowhere"])("shows only the sign-in page at %s when signed out", (path) => {
    const html = render(path, false);
    expect(html).toContain('type="password"');
    expect(html).not.toContain("<nav");
    expect(html).toBe(render("/", false));
  });

  it("says when no passcode has been set", () => {
    const html = render("/", false, false);
    expect(html).toContain("set up yet");
    expect(html).not.toContain("<input");
  });

  it("shows the header when signed in", () => {
    const html = render("/", true);
    for (const text of ["Songs", "Add song", "Sign out"]) expect(html).toContain(text);
    expect(html).not.toContain('type="password"');
  });

  it("gives the practice screen the whole window", () => {
    expect(render("/songs/abc", true)).not.toContain("<nav");
    expect(render("/songs/abc/edit", true)).toContain("<nav");
  });
});
