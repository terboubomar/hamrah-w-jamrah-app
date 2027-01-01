import { describe, expect, it } from "vitest";

import type { Menu, MenuItem } from "./api";
import { joinNote, removable, splitNote } from "./orders";

const item = (description: string, category_id = "s") => ({ category_id, description }) as MenuItem;
const menu = {
  categories: [
    { id: "s", name: "الساندوتشات" },
    { id: "d", name: "المشروبات" },
  ],
} as Menu;

describe("what a customer leaves out", () => {
  it("reads the parts from the menu's own words", () => {
    expect(removable(menu, item("خبز الصاج و ثوم و طحينه و خس و بطاطس و مخلل"))).toEqual(["ثوم", "طحينة", "خس", "مخلل", "بطاطس"]);
    expect(removable(menu, item("خبز الصاج واللحم وطحينة والطماطم والبقدونس"))).toEqual(["طحينة", "طماطم", "بقدونس"]);
    expect(removable(menu, item("مع البطاطس والحمص ولمسة من البصل والبقدونس الطازج"))).toEqual(["بصل", "بقدونس", "حمص", "بطاطس"]);
    expect(removable(menu, item("ثوم", "d"))).toEqual([]);
  });

  it("writes a note the kitchen can read, and reads it back", () => {
    const parts = ["ثوم", "مخلل"];
    const note = joinNote(parts, " الصوص على جنب. شكرًا ");
    expect(note).toBe("بدون ثوم وبدون مخلل. الصوص على جنب. شكرًا");
    expect(splitNote(note, parts)).toEqual({ without: parts, text: "الصوص على جنب. شكرًا" });
    expect(splitNote("بدون جبن", parts)).toEqual({ without: [], text: "بدون جبن" });
    expect(splitNote("", parts)).toEqual({ without: [], text: "" });
    expect(joinNote([], "")).toBe("");
  });
});
