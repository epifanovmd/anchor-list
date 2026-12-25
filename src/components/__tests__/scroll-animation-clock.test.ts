import { createScrollAnimationClock } from "../scroll-animation-clock";

describe("createScrollAnimationClock", () => {
  const create = (platform: string) => {
    const time = { now: 1000 };

    return {
      time,
      clock: createScrollAnimationClock(platform, () => time.now),
    };
  };

  it("на Android помнит анимацию, пока та не доехала", () => {
    const { time, clock } = create("android");

    clock.onCommand(true);
    expect(clock.isAnimating()).toBe(true);

    time.now += 400;
    expect(clock.isAnimating()).toBe(false);
  });

  it("мгновенная команда анимацией не считается", () => {
    const { clock } = create("android");

    clock.onCommand(false);

    expect(clock.isAnimating()).toBe(false);
  });

  it("на iOS ждать нечего: мгновенный скролл отменяет анимацию сам", () => {
    const { clock } = create("ios");

    clock.onCommand(true);

    expect(clock.isAnimating()).toBe(false);
  });
});
