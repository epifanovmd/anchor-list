import type { FC } from "react";
import { memo, useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { ActionChip } from "../ui/ActionChip";
import { Stat } from "../ui/Stat";
import { StatRow } from "../ui/StatRow";
import { useTheme } from "../ui/theme";
import { Txt } from "../ui/Txt";
import { getDetailFigures, getMainFigures } from "./perf-figures";
import { PerfCell } from "./PerfCell";
import type { IPerfSession } from "./usePerfSession";

interface IPerfBarProps extends IPerfSession {
  /** Подробности открыты сразу. */
  isExpanded?: boolean;
}

/**
 * Числа встроенного замера под заголовком стенда.
 *
 * Одной строкой: список обязан занимать почти весь экран. Остальное — по
 * нажатию.
 */
export const PerfBar: FC<IPerfBarProps> = memo(
  ({ numbers, restart, isExpanded = false }) => {
    const { palette } = useTheme();
    const [isOpen, setOpen] = useState(isExpanded);
    const toggle = useCallback(() => setOpen(value => !value), []);

    return (
      <View
        style={[
          ss.bar,
          {
            backgroundColor: palette.surface,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <Pressable
          accessibilityLabel={"Замер"}
          accessibilityState={{ expanded: isOpen }}
          onPress={toggle}
          style={ss.main}
        >
          {numbers ? (
            getMainFigures(numbers).map(figure => (
              <PerfCell key={figure.label} {...figure} />
            ))
          ) : (
            <Txt role={"caption"} muted style={ss.empty}>
              {"Замер ждёт движения"}
            </Txt>
          )}
        </Pressable>
        {isOpen && numbers ? (
          <>
            {getDetailFigures(numbers).map(figures => (
              <StatRow key={figures[0]!.label}>
                {figures.map(figure => (
                  <Stat key={figure.label} {...figure} />
                ))}
              </StatRow>
            ))}
            <View style={ss.actions}>
              <ActionChip title={"Считать заново"} onPress={restart} />
            </View>
          </>
        ) : null}
      </View>
    );
  },
);

PerfBar.displayName = "PerfBar";

const ss = StyleSheet.create({
  actions: { flexDirection: "row", paddingBottom: 8, paddingHorizontal: 12 },
  bar: { borderBottomWidth: StyleSheet.hairlineWidth },
  empty: { flex: 1, textAlign: "center" },
  main: {
    alignItems: "center",
    flexDirection: "row",
    minHeight: 40,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
