import { useCallback, useEffect } from "react";
import type Animated from "react-native-reanimated";
import type { AnimatedRef } from "react-native-reanimated";
import { useFrameCallback } from "react-native-reanimated";

import type { ScreenProbe } from "../core";
import type { IListPerfRecorder, IScreenNode } from "../perf";
import { listPerf } from "../perf";
import { JumpWatcher } from "./jump-watcher";
import { createUiFrameSource } from "./ui-frame-source";
import type { IBlankProbeOptions } from "./useBlankProbe";
import { useBlankProbe } from "./useBlankProbe";
import { usePaintProbe } from "./usePaintProbe";
import type { IRowProbeOptions } from "./useRowProbe";
import { useRowProbe } from "./useRowProbe";

export interface IScreenProbeHookOptions extends Omit<
  IBlankProbeOptions & IRowProbeOptions,
  "perf"
> {
  scrollRef: AnimatedRef<Animated.ScrollView>;
  /** Ядро списка: что нарисовано и куда писать. */
  source: { perf: IListPerfRecorder; screen: ScreenProbe };
}

let hasUiFrames = false;

/** Кадры UI-потока одни на приложение, сколько бы списков ни было. */
const attachUiFrames = (): void => {
  if (hasUiFrames) return;

  hasUiFrames = true;
  listPerf.setUiFrames(createUiFrameSource());
};

/**
 * Что на экране, пока идёт замер: пустоты, рывки, путь данных и переходы.
 *
 * Связывает ядро, которое знает, что нарисовало, с пробами на UI-потоке,
 * которые знают, когда это увидели. Выключенный замер не стоит ничего: обход
 * кадров не идёт, ядро молчит.
 */
export const useScreenProbe = ({
  source: { perf, screen },
  scrollRef,
  contentRef,
  expectedShift,
  scrollOffset,
  scrollLength,
  isDragging,
  isMomentum,
  isGliding,
  insetEnd,
  horizontal,
}: IScreenProbeHookOptions): void => {
  const paint = usePaintProbe(perf);
  const blank = useBlankProbe({ insetEnd, perf, scrollLength, scrollOffset });
  const row = useRowProbe({
    horizontal,
    insetEnd,
    isDragging,
    isGliding,
    isMomentum,
    perf,
    contentRef,
    expectedShift,
    scrollLength,
    scrollOffset,
  });
  const { check: checkPaint, mark } = paint;
  const { check: checkBlank, setCoverage } = blank;
  const { check: checkRow, onCommit, track } = row;

  const frames = useFrameCallback(
    useCallback(() => {
      "worklet";

      checkPaint();
      checkBlank();
      checkRow();
    }, [checkPaint, checkBlank, checkRow]),
    false,
  );

  useEffect(() => {
    attachUiFrames();

    const jumps = new JumpWatcher({
      getInset: () => insetEnd?.value ?? 0,
      getScroll: () => scrollOffset.value,
      getViewport: () => scrollRef.current as unknown as IScreenNode | null,
      horizontal,
      isInterrupted: () => isDragging.value || isMomentum.value,
      perf,
    });
    const stop = () => {
      frames.setActive(false);
      screen.setListener(undefined);
      jumps.cancel();
      track();
      setCoverage(undefined);
    };
    const start = () => {
      frames.setActive(true);
      screen.setListener({
        onCoverage: coverage => {
          setCoverage(coverage);
          onCommit();
        },
        onJump: jump => jumps.watch(jump),
        onPaint: mark,
        onTrack: track,
      });
    };

    const unsubscribe = listPerf.subscribe(enabled =>
      enabled ? start() : stop(),
    );

    return () => {
      unsubscribe();
      stop();
    };
  }, [
    perf,
    screen,
    frames,
    mark,
    setCoverage,
    onCommit,
    track,
    scrollRef,
    scrollOffset,
    insetEnd,
    isDragging,
    isMomentum,
    horizontal,
  ]);
};
