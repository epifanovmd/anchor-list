import type { ReactElement } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { useTheme } from "./theme";
import { Txt } from "./Txt";

/** Вариант переключателя. */
export interface ISegment<TValue> {
  value: TValue;
  title: string;
}

interface ISegmentedProps<TValue> {
  /** Подпись слева от вариантов; без неё переключатель во всю ширину. */
  title?: string;
  options: readonly ISegment<TValue>[];
  value: TValue;
  onChange: (value: TValue) => void;
}

/** Выбор одного из нескольких: все варианты на виду. */
export const Segmented = <TValue extends string | number>({
  title,
  options,
  value,
  onChange,
}: ISegmentedProps<TValue>): ReactElement => {
  const { palette } = useTheme();

  return (
    <View style={ss.block}>
      {title === undefined ? null : (
        <Txt role={"label"} style={ss.title}>
          {title}
        </Txt>
      )}
      <View style={[ss.track, { backgroundColor: palette.pill }]}>
        {options.map(option => {
          const isSelected = option.value === value;

          return (
            <Pressable
              key={option.value}
              accessibilityRole={"button"}
              accessibilityState={{ selected: isSelected }}
              onPress={() => onChange(option.value)}
              style={[
                ss.segment,
                isSelected && [
                  ss.raised,
                  { backgroundColor: palette.background },
                ],
              ]}
            >
              <Txt
                role={"caption"}
                numberOfLines={1}
                muted={!isSelected}
                style={isSelected && ss.selected}
              >
                {option.title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const ss = StyleSheet.create({
  block: { gap: 6, paddingVertical: 4 },
  raised: { boxShadow: "0px 1px 3px rgba(0, 0, 0, 0.14)" },
  segment: {
    alignItems: "center",
    borderRadius: 8,
    flexGrow: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  selected: { fontWeight: "600" },
  title: { paddingHorizontal: 2 },
  track: { borderRadius: 10, flexDirection: "row", padding: 2 },
});
