import { expect, it } from "vitest";
import { ctaDisabled, EMPTY_ANSWERS } from "./navigation";

it("requires a brand name and validates the website only when supplied", () => {
  const brand = { ...EMPTY_ANSWERS, brandName: "Studio" };
  expect(ctaDisabled(4, EMPTY_ANSWERS)).toBe(true);
  expect(ctaDisabled(4, brand)).toBe(false);
  expect(ctaDisabled(4, { ...brand, websiteUrl: "   " })).toBe(false);
  expect(ctaDisabled(4, { ...brand, websiteUrl: "invalid" })).toBe(true);
  expect(ctaDisabled(4, { ...brand, websiteUrl: "https://example.com" })).toBe(false);
});
