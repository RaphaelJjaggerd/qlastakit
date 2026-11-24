// Card 2.1a: every navigation node that points at a page has a route whose static data key
// is the node's `key`. A mistyped key leaves the node never highlighted and its page without
// a menu entry, and nothing else would notice.
import { describe, expect, it } from "vitest";
import { routeTree } from "../routeTree.gen";
import { navigationConfig, type NavNode } from "./navigation.config";

interface RouteLike {
  options?: { staticData?: { key?: string } };
  children?: Record<string, RouteLike> | RouteLike[];
}

/** The static data key of every route in the tree. */
function routeKeys(route: RouteLike, keys = new Set<string>()): Set<string> {
  const key = route.options?.staticData?.key;
  if (key) keys.add(key);
  for (const child of Object.values(route.children ?? {})) routeKeys(child, keys);
  return keys;
}

/** Keys of nodes with a target path (groups and titles have none) that no route declares. */
function unmatchedNavKeys(tree: NavNode[], keys: Set<string>): string[] {
  return tree.flatMap((node) => [
    ...(node.path && !keys.has(node.key) ? [node.key] : []),
    ...unmatchedNavKeys(node.subMenu, keys),
  ]);
}

const node = (key: string, over: Partial<NavNode> = {}): NavNode => ({
  key,
  path: `/${key}`,
  titleKey: "nav.home",
  icon: "overview",
  type: "item",
  authority: [],
  subMenu: [],
  ...over,
});

describe("navigation keys", () => {
  const keys = routeKeys(routeTree as unknown as RouteLike);

  it("reads the real route keys", () => {
    expect(keys).toContain("home");
    expect(keys).toContain("sign-in");
  });

  it("matches every node in the real navigation tree to a route", () => {
    expect(unmatchedNavKeys(navigationConfig, keys)).toEqual([]);
  });

  it("reports a mistyped key, also inside a group", () => {
    const tree = [
      node("home"),
      node("reprots"),
      node("settings", {
        path: "",
        type: "collapse",
        subMenu: [node("sign-in"), node("sign-inn")],
      }),
    ];
    expect(unmatchedNavKeys(tree, keys)).toEqual(["reprots", "sign-inn"]);
  });

  it("does not ask a group heading without a path for a route", () => {
    expect(unmatchedNavKeys([node("account", { path: "", type: "title" })], keys)).toEqual([]);
  });
});
