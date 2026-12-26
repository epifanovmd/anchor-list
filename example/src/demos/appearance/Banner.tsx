import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { Txt, useTheme } from "../../ui";

interface IBannerProps {
  title: string;
  text: string;
}

/** Шапка или подвал списка. */
export const Banner: FC<IBannerProps> = memo(({ title, text }) => {
  const { palette } = useTheme();

  return (
    <View style={[ss.card, { backgroundColor: palette.accentSoft }]}>
      <Txt role={"title"}>{title}</Txt>
      <Txt role={"caption"} muted>
        {text}
      </Txt>
    </View>
  );
});

Banner.displayName = "Banner";

const ss = StyleSheet.create({
  card: { borderRadius: 16, gap: 4, marginHorizontal: 12, padding: 16 },
});
