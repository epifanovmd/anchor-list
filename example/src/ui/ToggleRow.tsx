import type { FC } from "react";
import { memo, useCallback } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";

import { useTheme } from "./theme";
import { Txt } from "./Txt";

interface IToggleRowProps {
  title: string;
  /** Что увидит пользователь, переключив: одной короткой фразой. */
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

/** Переключатель проверяемого поведения. */
export const ToggleRow: FC<IToggleRowProps> = memo(
  ({ title, hint, value, onChange }) => {
    const { palette } = useTheme();
    const toggle = useCallback(() => onChange(!value), [onChange, value]);

    return (
      <Pressable accessible={false} onPress={toggle} style={ss.row}>
        <View style={ss.texts}>
          <Txt role={"label"}>{title}</Txt>
          {hint === undefined ? null : (
            <Txt role={"caption"} muted>
              {hint}
            </Txt>
          )}
        </View>
        <Switch
          accessibilityLabel={title}
          style={ss.control}
          trackColor={{ true: palette.accent }}
          value={value}
          onValueChange={onChange}
        />
      </Pressable>
    );
  },
);

ToggleRow.displayName = "ToggleRow";

const ss = StyleSheet.create({
  // Свой `alignSelf` у Switch прижимает его к верху строки.
  control: { alignSelf: "center" },
  row: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 44,
  },
  texts: { flex: 1, gap: 1, paddingRight: 12 },
});
