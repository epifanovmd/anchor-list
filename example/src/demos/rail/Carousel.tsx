import type { IAnchorListSnap } from "@epifanovmd/anchor-list";
import { AnchorList } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo, useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { useSharedValue } from "react-native-reanimated";

import { CarouselDots } from "./CarouselDots";
import type { ICarouselPage } from "./CarouselPage";
import { CarouselPage } from "./CarouselPage";

const PAGES: readonly ICarouselPage[] = [
  { key: "one", title: "По одной странице", color: "#2F6FED" },
  { key: "two", title: "Бросок любой силы", color: "#8E5BF0" },
  { key: "three", title: "Встаёт по центру", color: "#12805C" },
  { key: "four", title: "Точки — с UI-потока", color: "#C2571A" },
];
const HEIGHT = 200;
const GAP = 12;
/** Сколько соседней страницы видно с каждого края. */
const PEEK = 28;

const SNAP: IAnchorListSnap<ICarouselPage> = {
  align: "center",
  oneAtATime: true,
  to: "item",
};
const keyOf = (page: ICarouselPage) => page.key;

/** Карусель: снап по центру, не дальше одной страницы за бросок. */
export const Carousel: FC = memo(() => {
  const { width } = useWindowDimensions();
  const pageWidth = width - 2 * PEEK;
  const scrollOffset = useSharedValue(0);
  const sharedValues = useMemo(() => ({ scrollOffset }), [scrollOffset]);

  return (
    <>
      <AnchorList
        horizontal
        data={PAGES}
        renderItem={({ item }) => (
          <CarouselPage page={item} width={pageWidth} />
        )}
        keyExtractor={keyOf}
        getFixedItemSize={() => pageWidth}
        estimatedItemSize={pageWidth}
        gap={GAP}
        snap={SNAP}
        decelerationRate={"fast"}
        contentContainerStyle={{ paddingHorizontal: PEEK }}
        sharedValues={sharedValues}
        showsScrollIndicator={false}
        style={{ height: HEIGHT }}
      />
      <CarouselDots
        count={PAGES.length}
        pageLength={pageWidth + GAP}
        scrollOffset={scrollOffset}
      />
    </>
  );
});

Carousel.displayName = "Carousel";
