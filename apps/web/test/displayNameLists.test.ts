import { describe, expect, it } from "vitest";
import { shownNames, type DisplayNames } from "../src/lib/displayNames";
import { friendPresence } from "../src/lib/friends";
import { hiddenMembers, offlineMembers, onlineRows } from "../src/lib/members";
import { matchPlaces } from "../src/lib/switcher";

const handles = { 5: "mira", 6: "ally_k", 7: "tobi" };
const display = (name: string): DisplayNames => ({ 5: { name, showHandle: false } });

describe("display names in lists", () => {
  const names = shownNames(display("Zed"), handles, []);
  it("sorts by the name shown, and keeps handles and ids", () => {
    expect(offlineMembers(handles, {}, [], names.of)).toEqual([{ id: 6, name: "ally_k" }, { id: 7, name: "tobi" }, { id: 5, name: "mira" }]);
    expect(hiddenMembers(handles, { 5: 1, 7: 2 }, [], names.of).map((m) => m.name)).toEqual(["tobi", "mira"]);
    const users = [{ name: "mira", userId: 5 }, { name: "yan", userId: null }];
    expect(onlineRows(users, [], names.of)).toEqual([{ user: users[1] }, { user: users[0] }]);
  });

  it("finds a person by either name", () => {
    const places = [{ name: "Zed (@mira)", alias: "mira" }, { name: "tobi" }];
    expect(matchPlaces(places, "zed")).toEqual([places[0]]);
    expect(matchPlaces(places, "mir")).toEqual([places[0]]);
    expect(matchPlaces(places, "x")).toEqual([]);
  });

  it("shows a friend as their server does, and keeps the friend's name", () => {
    const friend = { origin: "https://a.example", user: 5, name: "mira" };
    const server = { origin: friend.origin, name: "A", online: {}, users: {}, voiceName: () => null };
    expect(friendPresence([friend], [{ ...server, displayNames: display("Zed") }])[0]).toMatchObject({ friend, shown: { name: "Zed", handle: "mira" } });
    expect(friendPresence([friend], [server])[0]).not.toHaveProperty("shown");
  });
});
