import { act, createElement } from "react";
import TestRenderer from "react-test-renderer";

import type {
  IAnchorListContextValue,
  IAnchorListStickyGeometry,
} from "../../model";
import { ListContextProvider, ListStore } from "../../model";
import type { IStickyAnchor } from "../useStickyAnchor";
import { useStickyAnchor } from "../useStickyAnchor";

const setup = () => {
  const store = new ListStore();
  const item = { id: "day" };
  const state: { geometry: IAnchorListStickyGeometry } = {
    geometry: { position: 100, size: 40, limit: 900 },
  };
  const seen: IStickyAnchor[] = [];
  const value = {
    store,
    runtime: {
      // Ядро собирает ответ заново на каждый вопрос.
      getStickyGeometry: () => ({ ...state.geometry }),
      getItemAt: () => item,
      getItemKeyAt: () => "day",
    },
    sticky: [],
  } as unknown as IAnchorListContextValue;
  const Probe = () => {
    seen.push(useStickyAnchor(0));

    return null;
  };

  act(() => {
    TestRenderer.create(
      createElement(ListContextProvider, { value }, createElement(Probe)),
    );
  });

  return { store, state, seen };
};

describe("useStickyAnchor", () => {
  it("замер строки под якорем не перерисовывает прилипшую копию", () => {
    const { store, seen } = setup();

    act(() => store.set("totalSize", 5000));
    act(() => store.set("totalSize", 5032));

    expect(seen).toHaveLength(1);
  });

  it("сдвинувшийся якорь перечитывается", () => {
    const { store, state, seen } = setup();

    state.geometry = { position: 160, size: 40, limit: 960 };
    act(() => store.set("totalSize", 5060));

    expect(seen).toHaveLength(2);
    expect(seen[1]!.geometry?.position).toBe(160);
  });
});
