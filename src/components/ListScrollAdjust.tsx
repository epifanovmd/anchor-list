import React, {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";

import { getExpectedScroll, NO_EXPECTED_SHIFT } from "../core";
import { useListSignal, useNativeMount } from "../hooks";
import {
  useListExpectedShift,
  useListHorizontal,
  useListRuntime,
  useListScrollOffset,
  useListStore,
} from "../model";
import { getAxisAnchorStyle } from "./axis";
import { getAdjustBias } from "./scroll-adjust-bias";

/** Сколько ждать, пока нативный слой применит сдвиг, мс. */
const EXPECTED_SHIFT_MS = 100;

/**
 * Якорь компенсации позиции.
 *
 * Первый ребёнок контента и нулевой размер: нативное удержание позиции
 * (`minIndexForVisible: 0`) запоминает его кадр перед mount-транзакцией и после
 * неё добавляет смещение этого кадра к `contentOffset`. Скролл и раскладка
 * меняются в одной транзакции, поэтому промежуточного кадра не возникает — в
 * отличие от программного скролла, который приходит отдельно и вдобавок
 * обрывает жест и инерцию.
 */
export const ListScrollAdjust = memo(() => {
  const adjust = useListSignal("scrollAdjust") ?? 0;
  const horizontal = useListHorizontal();
  const store = useListStore();
  const largest = useRef(0);
  const bias = useSyncExternalStore(
    useCallback(
      (onChange: () => void) => store.listen("contentSize", onChange),
      [store],
    ),
    () => {
      // Только вперёд: вернись распорка ближе, когда контент укоротился, —
      // нативный слой принял бы это за сдвиг.
      largest.current = Math.max(
        largest.current,
        getAdjustBias(store.peek("contentSize") ?? 0),
      );

      return largest.current;
    },
  );
  const style = useMemo(
    () => [styles.anchor, getAxisAnchorStyle(adjust + bias, horizontal)],
    [adjust, bias, horizontal],
  );

  const runtime = useListRuntime();

  useNativeMount(bias, runtime.onAnchorCommitted, runtime.onAnchorMounted);

  const expectedShift = useListExpectedShift();
  const scrollOffset = useListScrollOffset();
  const requested = useRef(adjust);
  /** Сдвиг, которого ещё ждём. Свой: ответ UI-потока о записанном запаздывает. */
  const awaited = useRef(NO_EXPECTED_SHIFT);

  // Вместе с местами строк, одним коммитом: по ним прилипание считается сразу, а
  // скролл сдвинется, только когда нативный слой этот коммит применит.
  useLayoutEffect(() => {
    const delta = adjust - requested.current;

    if (delta === 0) return;

    requested.current = adjust;

    const from = scrollOffset.value;

    // Смещение не двинулось — прошлый сдвиг ещё в пути, и нативный слой применит
    // оба разом.
    awaited.current = {
      from,
      delta: getExpectedScroll(from, awaited.current) - from + delta,
    };
    expectedShift.value = awaited.current;

    // Нативный слой мог сдвинуть и меньше — у края контента, — и вечно ждать
    // остатка нельзя.
    const timer = setTimeout(() => {
      awaited.current = NO_EXPECTED_SHIFT;
      expectedShift.value = NO_EXPECTED_SHIFT;
    }, EXPECTED_SHIFT_MS);

    return () => clearTimeout(timer);
  }, [adjust, expectedShift, scrollOffset]);

  // Новое смещение — новый узел: переставленный прежний нативный слой счёл бы
  // уехавшей опорой и сдвинул бы скролл на миллионы точек.
  return <View key={bias} style={style} pointerEvents={"none"} />;
});

ListScrollAdjust.displayName = "ListScrollAdjust";

const styles = StyleSheet.create({
  anchor: {
    height: 0,
    position: "absolute",
    width: 0,
  },
});
