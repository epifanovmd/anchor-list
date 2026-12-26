import type { FC, ReactNode } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

interface IStatRowProps {
  children: ReactNode;
}

/** Величины стенда в один ряд над списком. */
export const StatRow: FC<IStatRowProps> = memo(({ children }) => (
  <View style={ss.row}>{children}</View>
));

StatRow.displayName = "StatRow";

const ss = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 6,
    paddingBottom: 8,
    paddingHorizontal: 12,
  },
});
