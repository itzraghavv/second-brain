import { expect, it } from "vitest";
import { placeOf } from "./place";

const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

it("prefers the site's name, and else shows the address", () => {
  expect(placeOf({ title: "A", site: "YouTube", url })).toBe("YouTube");
  expect(placeOf({ title: "A", site: null, url })).toBe(
    "youtube.com/watch?v=dQw4w9WgXcQ",
  );
});

it("doesn't repeat an address that is the name already", () => {
  expect(placeOf({ title: null, site: null, url })).toBeNull();
  expect(placeOf({ title: null, site: null, url: null })).toBeNull();
});
