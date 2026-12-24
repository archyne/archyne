import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addField,
  closeGaps,
  fields,
  layout,
  moveField,
  readPacket,
  removeField,
  title,
  withField,
  withTitle,
  writePacket,
} from "./packet";

const UDP = `packet-beta
  title UDP
  0-15: "Source port"
  16-31: "Destination port"
  %% then the length, by width
  +16: "Length"
  48-63: "Checksum"
  64: "Flag"
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();
const bits = (code: string) => {
  const lines = readPacket(code);
  const at = layout(lines);
  return fields(lines).map(({ index, field }) => [
    field.label,
    at.get(index)!.from,
    at.get(index)!.to,
  ]);
};

describe("reading and writing", () => {
  it("reads fields by bits, by width, and of one bit", () => {
    expect(bits(UDP)).toEqual([
      ["Source port", 0, 15],
      ["Destination port", 16, 31],
      ["Length", 32, 47],
      ["Checksum", 48, 63],
      ["Flag", 64, 64],
    ]);
    expect(title(readPacket(UDP))).toBe("UDP");
  });

  it("writes back the same text when nothing changed", () => {
    expect(writePacket(readPacket(UDP))).toBe(UDP);
  });

  it("renames a field by its line alone, quotes made curly", async () => {
    const lines = readPacket(UDP);
    const out = writePacket(withField(lines, fields(lines)[0].index, { label: 'Src "port"' }));
    expect(out).toBe(UDP.replace('"Source port"', '"Src ”port”"'));
    await parses(out);
  });
});

describe("widths and order", () => {
  it("widens a field, and the fields after it written by bits move along", async () => {
    const lines = readPacket(UDP);
    const out = writePacket(withField(lines, fields(lines)[1].index, { width: 24 }));
    expect(out).toBe(
      UDP.replace("16-31:", "16-39:").replace("48-63:", "56-71:").replace("  64:", "  72:"),
    );
    await parses(out);
  });

  it("moves a field, the bits following", async () => {
    const lines = readPacket(UDP);
    const out = writePacket(moveField(lines, fields(lines).at(-1)!.index, -1));
    expect(bits(out).slice(3)).toEqual([
      ["Flag", 48, 48],
      ["Checksum", 49, 64],
    ]);
    expect(out).toContain('  48: "Flag"\n  49-64: "Checksum"\n');
    await parses(out);
  });

  it("adds a field after the last in the same form, and removes one", async () => {
    let lines = addField(readPacket(UDP), "Data", 32);
    expect(writePacket(lines)).toContain('  64: "Flag"\n  65-96: "Data"\n');
    lines = removeField(lines, fields(lines)[0].index);
    expect(bits(writePacket(lines))[0]).toEqual(["Destination port", 0, 15]);
    await parses(writePacket(lines));
    const relative = addField(readPacket('packet-beta\n  +8: "A"\n'), "B", 4);
    expect(writePacket(relative)).toBe('packet-beta\n  +8: "A"\n  +4: "B"\n');
  });
});

describe("what Mermaid refuses", () => {
  const GAPPY = 'packet-beta\n  0-15: "A"\n  20-31: "B"\n  33-30: "C"\n';

  it("finds a gap and a field that ends before it starts", async () => {
    await expect(mermaid.parse(GAPPY)).rejects.toThrow(/not contiguous/);
    const lines = readPacket(GAPPY);
    const at = layout(lines);
    expect(fields(lines).map(({ index }) => at.get(index)!.problem?.key ?? null)).toEqual([
      null,
      "packet.gap",
      "packet.backwards",
    ]);
  });

  it("closes the gaps so Mermaid takes it", async () => {
    const out = writePacket(closeGaps(readPacket(GAPPY)));
    expect(out).toBe('packet-beta\n  0-15: "A"\n  16-27: "B"\n  28: "C"\n');
    await parses(out);
  });
});

describe("the title", () => {
  it("is set, added after the header, and removed", () => {
    expect(writePacket(withTitle(readPacket(UDP), "UDP header"))).toContain(
      "  title UDP header\n",
    );
    expect(writePacket(withTitle(readPacket('packet-beta\n  0: "A"\n'), "T"))).toBe(
      'packet-beta\n  title T\n  0: "A"\n',
    );
    expect(writePacket(withTitle(readPacket(UDP), ""))).not.toContain("title");
  });
});
