import type { FC } from "react";
import { memo, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Txt, useTheme } from "../../ui";
import type { DemoId, IDemoEntry } from "../demo-registry";

interface IDemoCardProps {
  entry: IDemoEntry;
  onPress: (id: DemoId) => void;
}

/** Карточка стенда: название, что на нём делать и какие пропы он показывает. */
export const DemoCard: FC<IDemoCardProps> = memo(
  ({ entry: { id, title, description, color, covers }, onPress }) => {
    const { palette } = useTheme();
    const handlePress = useCallback(() => onPress(id), [onPress, id]);

    return (
      <Pressable
        accessibilityRole={"button"}
        accessibilityLabel={title}
        onPress={handlePress}
        style={({ pressed }) => [
          ss.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
          pressed && ss.pressed,
        ]}
      >
        <View style={ss.texts}>
          <View style={ss.head}>
            <View style={[ss.mark, { backgroundColor: color }]} />
            <Txt role={"title"}>{title}</Txt>
          </View>
          <Txt role={"caption"} muted>
            {description}
          </Txt>
          <View style={ss.tags}>
            {covers.map(prop => (
              <View
                key={prop}
                style={[ss.tag, { backgroundColor: palette.panel }]}
              >
                <Txt role={"caption"} muted>
                  {prop}
                </Txt>
              </View>
            ))}
          </View>
        </View>
      </Pressable>
    );
  },
);

DemoCard.displayName = "DemoCard";

const ss = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  head: { alignItems: "center", flexDirection: "row", gap: 8 },
  mark: { borderRadius: 5, height: 10, width: 10 },
  pressed: { opacity: 0.6 },
  tag: { borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  texts: { gap: 3 },
});
