import { act, createElement } from "react";
import TestRenderer from "react-test-renderer";

const mockUi: (() => void)[] = [];

jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {},
  runOnUI: (worklet: () => void) => () => mockUi.push(worklet),
}));
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (report: () => void) => report(),
}));

// Импорт после мока: модуль тянет Reanimated на верхнем уровне.
const { useNativeMount } =
  require("../useNativeMount") as typeof import("../useNativeMount");

describe("useNativeMount", () => {
  let frames: (() => void)[] = [];
  const log: string[] = [];
  const onCommit = () => log.push("коммит");
  const onMount = () => log.push("смонтирован");
  const nextFrame = () => frames.splice(0).forEach(frame => frame());

  const Probe = ({ identity }: { identity: number }) => {
    useNativeMount(identity, onCommit, onMount);

    return null;
  };
  const render = () => {
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(createElement(Probe, { identity: 0 }));
    });

    return renderer;
  };

  beforeEach(() => {
    frames = [];
    log.length = 0;
    mockUi.length = 0;
    globalThis.requestAnimationFrame = callback =>
      frames.push(() => callback(0));
    globalThis.cancelAnimationFrame = () => {
      frames = [];
    };
  });

  it("сообщает не раньше, чем главный поток прошёл свою очередь", () => {
    render();
    expect(log).toEqual(["коммит"]);

    nextFrame();
    expect(log).toEqual(["коммит"]);

    mockUi.splice(0).forEach(run => run());
    expect(log).toEqual(["коммит"]);

    nextFrame();
    expect(log).toEqual(["коммит", "смонтирован"]);
  });

  it("новый узел ждёт заново, а ответ о прежнем не в счёт", () => {
    const renderer = render();

    nextFrame();
    act(() => renderer.update(createElement(Probe, { identity: 1 })));
    mockUi.splice(0).forEach(run => run());
    nextFrame();
    expect(log).toEqual(["коммит", "коммит"]);

    mockUi.splice(0).forEach(run => run());
    nextFrame();
    expect(log).toEqual(["коммит", "коммит", "смонтирован"]);
  });

  it("размонтированный молчит", () => {
    const renderer = render();

    nextFrame();
    act(() => renderer.unmount());
    mockUi.splice(0).forEach(run => run());
    nextFrame();

    expect(log).toEqual(["коммит"]);
  });
});
