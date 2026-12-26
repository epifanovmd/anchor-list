import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { Txt } from "../../ui";

/** Страница карусели. */
export interface ICarouselPage {
  key: string;
  title: string;
  color: string;
}

interface ICarouselPageProps {
  page: ICarouselPage;
  width: number;
}

export const CarouselPage: FC<ICarouselPageProps> = memo(({ page, width }) => (
  <View style={[ss.page, { backgroundColor: page.color, width }]}>
    <Txt role={"title"} style={ss.title}>
      {page.title}
    </Txt>
  </View>
));

CarouselPage.displayName = "CarouselPage";

const ss = StyleSheet.create({
  // Без `flex`: вдоль оси слот тянется за содержимым, и он сжал бы страницу.
  page: {
    borderRadius: 18,
    justifyContent: "flex-end",
    padding: 16,
  },
  title: { color: "#FFFFFF" },
});
