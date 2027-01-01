import { describe, expect, it } from "vitest";

import type { Menu, MenuItem } from "./api";
import { joinNote, removable, splitNote } from "./orders";

const item = (description: string, category_id = "s") => ({ category_id, description, options: [] }) as unknown as MenuItem;
const menu = {
  categories: [
    { id: "s", name: "الساندوتشات" },
    { id: "d", name: "المشروبات" },
    { id: "p", name: "صحن الشاورما العربى" },
    { id: "o", name: "عروضنا" },
  ],
  items: [
    { category_id: "s", name: "أوصال لحم", description: "مع البطاطس والحمص ولمسة من البصل والبقدونس الطازج", options: [] },
    { category_id: "s", name: "كباب دجاج", description: "مع صوص الثوم والبطاطس والخس الطازج", options: [] },
  ],
} as unknown as Menu;

describe("what a customer leaves out", () => {
  it("reads the parts from the menu's own words", () => {
    expect(removable(menu, item("خبز الصاج و ثوم و طحينه و خس و بطاطس و مخلل"))).toEqual(["ثوم", "طحينة", "خس", "مخلل", "بطاطس"]);
    expect(removable(menu, item("خبز الصاج واللحم وطحينة والطماطم والبقدونس"))).toEqual(["طحينة", "طماطم", "بقدونس"]);
    expect(removable(menu, item("مع البطاطس والحمص ولمسة من البصل والبقدونس الطازج"))).toEqual(["بصل", "بقدونس", "حمص", "بطاطس"]);
    expect(removable(menu, item("ثوم", "d"))).toEqual([]);
  });

  it("covers plates, and offers through their sandwiches", () => {
    expect(removable(menu, item("شاورما الدجاج - البطاطس - الصوص ( ثوم - ثوم حار - طحينة )", "p"))).toEqual(["ثوم", "ثوم حار", "طحينة", "بطاطس"]);
    const option = { id: "1", choices: [{ id: "a", name: "أوصال لحم" }, { id: "b", name: "كباب دجاج" }] };
    const combo = { ...item("ساندويتشك المفضل", "o"), options: [option] } as unknown as MenuItem;
    expect(removable(menu, combo)).toEqual([]);
    expect(removable(menu, combo, ["1:b"])).toEqual(["ثوم", "خس", "بطاطس"]);
    // The box of hummus stays: only the sandwiches' own parts can go.
    expect(removable(menu, item("أوصال لحم، كباب دجاج، مع علبة حمص", "o"))).toEqual(["ثوم", "خس", "بصل", "بقدونس", "بطاطس"]);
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
