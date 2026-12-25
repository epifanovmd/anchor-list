import type { FC, ReactNode } from "react";
import { useMemo } from "react";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
} from "react-native-reanimated";

import type { IResizeMotion } from "../hooks";
import { ListItemFrameProvider, useListHorizontal } from "../model";
import { getAxisSlotStyle, getAxisTranslate } from "./axis";
import { ListResizeSlot } from "./ListResizeSlot";

interface IListResizeFrameProps {
  position: number;
  size: number;
  clipped: boolean;
  resize: IResizeMotion;
  children: ReactNode;
}

/** Слот обычной строки, которая плавно меняет место и размер. */
export const ListResizeFrame: FC<IListResizeFrameProps> = ({
  position,
  size,
  clipped,
  resize,
  children,
}) => {
  const horizontal = useListHorizontal();
  const { shift, reveal } = resize;
  const shiftMotion = shift.motion;
  const revealMotion = reveal.motion;
  const shiftBase = shift.base;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: getAxisTranslate(
      shiftMotion.value - revealMotion.value,
      horizontal,
    ),
  }));
  const style = useMemo(
    () =>
      getAxisSlotStyle({
        position: position + shift.offset - reveal.offset,
        clipSize: clipped ? size : undefined,
        horizontal,
      }),
    [position, size, clipped, shift.offset, reveal.offset, horizontal],
  );
  const left = useDerivedValue(() => shiftBase.value + shiftMotion.value);
  const frame = useMemo(
    () => ({ position, size, shift: left }),
    [position, size, left],
  );

  return (
    <Animated.View style={[style, animatedStyle]}>
      <ListResizeSlot resize={resize}>
        <ListItemFrameProvider value={frame}>{children}</ListItemFrameProvider>
      </ListResizeSlot>
    </Animated.View>
  );
};

ListResizeFrame.displayName = "ListResizeFrame";
