import React, {
  memo,
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";

import { useListSignal } from "../hooks";
import { useListHorizontal, useListStore } from "../model";
import { getAxisAnchorStyle } from "./axis";
import { getAdjustBias } from "./scroll-adjust-bias";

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
