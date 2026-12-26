import type { FC } from "react";
import { memo, useCallback, useLayoutEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { IPalette } from "../../ui";
import { Txt, useTheme } from "../../ui";
import type { HoldRowOrigin, IHoldRow } from "./hold-rows";
import type { RowRegistry } from "./row-registry";

interface IHoldRowProps {
  row: IHoldRow;
  /** За строкой наблюдают: она обязана стоять. */
  isWitness: boolean;
  registry: RowRegistry;
  onPress: (key: string) => void;
  onLongPress: (key: string) => void;
}

const stripeOf = (palette: IPalette, origin: HoldRowOrigin) =>
  ({
    edited: palette.warning,
    history: palette.border,
    inserted: palette.success,
  })[origin];

const ORIGIN_TITLES: Record<HoldRowOrigin, string> = {
  edited: "изменена",
  history: "",
  inserted: "новая",
};

/** Строка стенда: полоса слева говорит, что с ней сделали. */
export const HoldRow: FC<IHoldRowProps> = memo(
  ({ row, isWitness, registry, onPress, onLongPress }) => {
    const { palette } = useTheme();
    const node = useRef<View>(null);
    const { key, seq, height, origin } = row;

    useLayoutEffect(
      () => (node.current ? registry.add(key, node.current) : undefined),
      [registry, key],
    );

    const handlePress = useCallback(() => onPress(key), [onPress, key]);
    const handleLongPress = useCallback(
      () => onLongPress(key),
      [onLongPress, key],
    );

    return (
      <View ref={node} collapsable={false} style={[ss.slot, { height }]}>
        <Pressable
          onPress={handlePress}
          onLongPress={handleLongPress}
          style={[
            ss.card,
            { backgroundColor: palette.bubble, borderColor: palette.bubble },
            isWitness && {
              backgroundColor: palette.accentSoft,
              borderColor: palette.accent,
            },
          ]}
        >
          <View
            style={[ss.stripe, { backgroundColor: stripeOf(palette, origin) }]}
          />
          <Txt role={"label"}>{`Строка ${seq}`}</Txt>
          <Txt role={"caption"} muted numberOfLines={1}>
            {[
              `${height} pt`,
              ORIGIN_TITLES[origin],
              isWitness && "под наблюдением",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
        </Pressable>
      </View>
    );
  },
);

HoldRow.displayName = "HoldRow";

const ss = StyleSheet.create({
  card: {
    borderRadius: 12,
    borderWidth: 1.5,
    flex: 1,
    justifyContent: "center",
    overflow: "hidden",
    paddingLeft: 18,
    paddingRight: 12,
  },
  slot: { paddingHorizontal: 12 },
  stripe: { bottom: 0, left: 0, position: "absolute", top: 0, width: 5 },
});
