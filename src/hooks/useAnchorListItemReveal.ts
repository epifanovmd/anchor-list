import { useMemo } from "react";
import type { ViewStyle } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { useListHorizontal, useListItemReveal } from "../model";

/** Ход роста строки — для содержимого, которое держится её конца. */
export interface IAnchorListItemReveal {
  /**
   * Стиль узла, прижатого к видимому концу строки: низ пузыря, время, аватар.
   *
   * Только для `Animated.View`. Место в раскладке не меняет; занимает `margin`
   * вдоль оси списка и `transform` — свои задавайте узлу внутри или снаружи.
   */
  edgeStyle: readonly [
    ViewStyle | undefined,
    ReturnType<typeof useAnimatedStyle<ViewStyle>>,
  ];
  /**
   * Сколько точек строки ещё не открыто; в покое ноль, у сжимающейся — меньше
   * нуля: её прежний конец ещё ниже нового.
   *
   * Для эффектов — прозрачности, цвета. Место по нему не считайте: он приходит
   * с UI-потока отдельно от новой раскладки и может разойтись с ней на кадр.
   */
  hidden: SharedValue<number>;
}

/**
 * Плавный рост строки глазами ячейки — для
 * {@link IAnchorListProps.animateItemResize}.
 *
 * Зачем нужен: список открывает строку границей — содержимое сразу итоговое, а
 * видно его до кромки, которая доезжает вниз. Плоской строке этого достаточно.
 * У пузыря же внизу скругление и время отправки, и до конца перехода они были
 * бы срезаны.
 *
 * Со сжатием наоборот: содержимое короче сразу, а конец строки доезжает вверх, и
 * фон до него должен доставать за пределы ячейки.
 *
 * Стиль, а не одно число: половина сдвига обязана встать тем же коммитом, что и
 * новая высота. Посчитанный целиком на UI-потоке, он опаздывал на кадр, и низ
 * пузыря мелькал на каждой порции текста.
 *
 * Без пропа и в покое ничего не сдвигает. Вызывать можно только внутри
 * компонента, который вернул `renderItem`.
 */
export const useAnchorListItemReveal = (): IAnchorListItemReveal => {
  const horizontal = useListHorizontal();
  const reveal = useListItemReveal();
  const idle = useSharedValue(0);
  const offset = reveal?.offset ?? 0;
  const motion = reveal?.motion ?? idle;
  const hidden = reveal?.hidden ?? idle;

  const moving = useAnimatedStyle<ViewStyle>(() => ({
    transform: horizontal
      ? [{ translateX: -motion.value }]
      : [{ translateY: -motion.value }],
  }));

  return useMemo(() => {
    const placed: ViewStyle | undefined =
      offset === 0
        ? undefined
        : horizontal
          ? { marginLeft: -offset, marginRight: offset }
          : { marginBottom: offset, marginTop: -offset };

    return { edgeStyle: [placed, moving] as const, hidden };
  }, [offset, horizontal, moving, hidden]);
};
