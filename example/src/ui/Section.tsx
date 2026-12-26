import type { FC, ReactNode } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { useTheme } from "./theme";
import { Txt } from "./Txt";

interface ISectionProps {
  title: string;
  children: ReactNode;
}

/** Группа настроек с заголовком. */
export const Section: FC<ISectionProps> = memo(({ title, children }) => {
  const { palette } = useTheme();

  return (
    <View style={ss.block}>
      <Txt role={"caption"} muted style={ss.title}>
        {title}
      </Txt>
      <View style={[ss.card, { backgroundColor: palette.panel }]}>
        {children}
      </View>
    </View>
  );
});

Section.displayName = "Section";

const ss = StyleSheet.create({
  block: { gap: 6 },
  card: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  title: { paddingHorizontal: 4 },
});
