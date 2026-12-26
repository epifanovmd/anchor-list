import type {
  AnchorListState,
  IAnchorListSignals,
} from "@epifanovmd/anchor-list";
import { useAnchorListValue } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { Stat, Txt, useTheme } from "../../ui";

interface IReactStatePanelProps {
  state: AnchorListState;
  /** Сколько строк проходят порог видимости. */
  viewableCount: number;
}

const NUMBERS = [
  ["contentSize", "Контент"],
  ["totalSize", "Строки"],
  ["headerSize", "Шапка"],
  ["footerSize", "Подвал"],
  ["scrollLength", "Вьюпорт"],
  ["numContainers", "Контейнеры"],
  ["distanceFromStart", "До начала"],
  ["distanceFromEnd", "До конца"],
  ["scrollAdjust", "Компенсация"],
] as const satisfies readonly (readonly [keyof IAnchorListSignals, string])[];

/** То же состояние через React: каждое изменение — рендер этой панели. */
export const ReactStatePanel: FC<IReactStatePanelProps> = memo(
  ({ state, viewableCount }) => {
    const { palette } = useTheme();
    const first = useAnchorListValue(state, "firstVisibleIndex") ?? 0;
    const last = useAnchorListValue(state, "lastVisibleIndex") ?? 0;
    // Набор постоянен, и порядок вызова хуков от рендера к рендеру один.
    const values = NUMBERS.map(([name, label]) => ({
      label,
      // eslint-disable-next-line react-hooks/rules-of-hooks
      value: useAnchorListValue(state, name),
    }));
    /** Ref, а не состояние: счётчик считает рендеры, а не вызывает их. */
    const renders = useRef(0);

    renders.current++;

    return (
      <View style={[ss.card, { backgroundColor: palette.surface }]}>
        <Txt role={"caption"} style={ss.title}>
          {`state — React, рендеров панели: ${renders.current}`}
        </Txt>
        <View style={ss.grid}>
          <Stat label={"Видны"} value={`${first}–${last}`} />
          <Stat label={"Прошли порог"} value={String(viewableCount)} />
          {values.map(({ label, value }) => (
            <Stat
              key={label}
              label={label}
              value={value === undefined ? "—" : String(Math.round(value))}
            />
          ))}
        </View>
      </View>
    );
  },
);

ReactStatePanel.displayName = "ReactStatePanel";

const ss = StyleSheet.create({
  card: { borderRadius: 14, gap: 8, marginHorizontal: 12, padding: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  title: { fontWeight: "600" },
});
