import type { FC, ReactNode } from "react";
import { useMemo } from "react";
import type { ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
} from "react-native-reanimated";

import type { IResizeMotion } from "../hooks";
import { ListItemRevealProvider, useListHorizontal } from "../model";
import { getAxisAnchorStyle, getAxisTranslate } from "./axis";

interface IListResizeSlotProps {
  resize: IResizeMotion;
  children: ReactNode;
}

/**
 * Содержимое строки, открывающейся до нового размера.
 *
 * Слот — окно с итоговой длиной и границами. Он сдвинут к началу на ещё не
 * открытую часть, а содержимое внутри — на столько же обратно: верх строки
 * стоит, а нижняя граница окна доезжает до конца. Одними трансформами: анимация
 * длины стоила бы раскладки на каждый кадр.
 */
export const ListResizeSlot: FC<IListResizeSlotProps> = ({
  resize: { reveal },
  children,
}) => {
  const horizontal = useListHorizontal();
  const { offset, motion, base } = reveal;
  const hidden = useDerivedValue(() => base.value + motion.value);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: getAxisTranslate(motion.value, horizontal),
  }));
  const style = useMemo<ViewStyle>(
    () => ({
      flexDirection: horizontal ? "row" : "column",
      ...getAxisAnchorStyle(offset, horizontal),
    }),
    [offset, horizontal],
  );

  const value = useMemo(
    () => ({ offset, motion, hidden }),
    [offset, motion, hidden],
  );

  return (
    <Animated.View style={[style, animatedStyle]}>
      <ListItemRevealProvider value={value}>{children}</ListItemRevealProvider>
    </Animated.View>
  );
};

ListResizeSlot.displayName = "ListResizeSlot";
