import { describe, expect, it } from "vitest";
import { nearest, typos } from "./nearest";

describe("the nearest name to one there is not", () => {
  it("counts a slip once, a swapped pair included", () => {
    expect(typos("fraz", "frac")).toBe(1);
    expect(typos("usre", "user")).toBe(1);
    expect(typos("", "abc")).toBe(3);
    expect(typos("same", "same")).toBe(0);
  });

  it("puts a slip before a name that only holds the word", () => {
    const names = ["user-tie", "users", "user", "house", "circle-user"];
    expect(nearest("usr", names, 1)).toEqual(["user"]);
    expect(nearest("user", names)).toEqual(["user", "users", "user-tie"]);
  });

  it("offers nothing rather than anything", () => {
    expect(nearest("zzzzzz", ["user", "house"])).toEqual([]);
    expect(nearest("ab", ["abc", "ac"])).toEqual([]);
  });
});
