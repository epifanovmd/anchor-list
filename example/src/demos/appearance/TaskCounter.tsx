import type { FC } from "react";
import { memo } from "react";
import { Pressable, StyleSheet } from "react-native";

import { Txt, useTheme } from "../../ui";

interface ITaskCounterProps {
  title: string;
  value: number;
  color: string;
  onPress: () => void;
}

/** Счётчик нажатий с подписью, где он хранится. */
export const TaskCounter: FC<ITaskCounterProps> = memo(
  ({ title, value, color, onPress }) => {
    const { palette } = useTheme();

    return (
      <Pressable
        accessibilityLabel={title}
        accessibilityRole={"button"}
        onPress={onPress}
        style={[ss.chip, { backgroundColor: palette.background }]}
      >
        <Txt role={"caption"} style={value > 0 && [ss.counted, { color }]}>
          {`${title}: ${value}`}
        </Txt>
      </Pressable>
    );
  },
);

TaskCounter.displayName = "TaskCounter";

const ss = StyleSheet.create({
  counted: { fontWeight: "600" },
  chip: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
});
