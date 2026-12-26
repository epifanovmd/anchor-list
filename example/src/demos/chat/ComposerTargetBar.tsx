import type { FC } from "react";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Txt, useTheme } from "../../ui";
import type { ComposerTarget } from "./useComposer";

interface IComposerTargetBarProps {
  target: Exclude<ComposerTarget, { type: "new" }>;
  onCancel: () => void;
}

/** Над полем ввода: на что отвечаем или что правим. */
export const ComposerTargetBar: FC<IComposerTargetBarProps> = memo(
  ({ target: { type, message }, onCancel }) => {
    const { palette } = useTheme();

    return (
      <View style={[ss.bar, { borderLeftColor: palette.accent }]}>
        <View style={ss.texts}>
          <Txt role={"caption"} style={{ color: palette.accent }}>
            {type === "edit" ? "Правка" : `Ответ: ${message.author}`}
          </Txt>
          <Txt role={"caption"} muted numberOfLines={1}>
            {message.text}
          </Txt>
        </View>
        <Pressable
          accessibilityLabel={"Отменить"}
          hitSlop={12}
          onPress={onCancel}
        >
          <Txt role={"label"} muted>
            {"✕"}
          </Txt>
        </Pressable>
      </View>
    );
  },
);

ComposerTargetBar.displayName = "ComposerTargetBar";

const ss = StyleSheet.create({
  bar: {
    alignItems: "center",
    borderLeftWidth: 3,
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 12,
    marginTop: 8,
    paddingLeft: 8,
  },
  texts: { flex: 1 },
});
