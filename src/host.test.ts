import { afterEach, describe, expect, it } from "vitest";
import { hostOwnsFile, hostParams, isEmbedded, trustsParent } from "./host";

const at = (search: string) => history.replaceState(null, "", `/${search}`);
const meta = (content: string | null) => {
  document.querySelector('meta[name="archyne-host"]')?.remove();
  if (content === null) return;
  const m = document.createElement("meta");
  m.name = "archyne-host";
  m.content = content;
  document.head.append(m);
};

afterEach(() => {
  at("");
  meta(null);
});

describe("the embedding parameters", () => {
  it("come from the query string", () => {
    at("?embed=1&file=host");
    expect(isEmbedded()).toBe(true);
    expect(hostOwnsFile()).toBe(true);
  });

  it("or from the page's own meta, for a page handed over as a document", () => {
    meta("embed=1&peer=parent&file=host&styles=inline");
    expect(isEmbedded()).toBe(true);
    expect(hostOwnsFile()).toBe(true);
    expect(hostParams().get("styles")).toBe("inline");
  });

  it("leave the standalone app alone", () => {
    expect(isEmbedded()).toBe(false);
    expect(hostOwnsFile()).toBe(false);
    at("?file=host");
    expect(hostOwnsFile()).toBe(false);
  });
});

describe("trusting the framing page", () => {
  it("is never switched on over HTTP, whatever the page asks", () => {
    // jsdom serves the test page from http://localhost.
    at("?embed=1&peer=parent");
    expect(location.protocol).toBe("http:");
    expect(trustsParent()).toBe(false);
    meta("embed=1&peer=parent");
    expect(trustsParent()).toBe(false);
  });
});
