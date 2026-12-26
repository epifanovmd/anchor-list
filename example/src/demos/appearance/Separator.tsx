import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { useTheme } from "../../ui";

/** Черта под строкой; входит в её высоту. */
export const Separator: FC = memo(() => {
  const { palette } = useTheme();

  return <View style={[ss.line, { backgroundColor: palette.accent }]} />;
});

Separator.displayName = "Separator";

const ss = StyleSheet.create({
  line: { height: 1, marginHorizontal: 24, marginTop: 8, opacity: 0.4 },
});
