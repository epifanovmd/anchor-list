import type { FC } from "react";
import { memo, useCallback, useEffect, useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import type { IKeyboardInset } from "../ui";
import { Txt, useTheme } from "../ui";

/** Сколько едет отступ, когда меняется высота самой панели, мс. */
const INSET_STEP_MS = 200;
const MIC_SIZE = 40;
const MIC_STEP_MS = 250;

interface IMultilineComposerProps {
  keyboard: IKeyboardInset;
  /** Высота панели без безопасной зоны. */
  height: SharedValue<number>;
  text: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  /** Отступ доезжает до новой высоты плавно, а не ступенькой. */
  isSmooth: boolean;
}

/**
 * Панель ввода, схлопывающаяся при отправке.
 *
 * Устроена как в настоящем мессенджере: пока есть текст, поле занимает место
 * микрофона, а после отправки микрофон возвращается пружиной. От смены ширины
 * поле и перемеряется — схлопывается на её первых кадрах. Нижний отступ списка
 * едет следом, то есть уже во время прокрутки к новому сообщению.
 */
export const MultilineComposer: FC<IMultilineComposerProps> = memo(
  ({ keyboard, height, text, onChangeText, onSend, isSmooth }) => {
    const { palette } = useTheme();
    const { occludedBottom } = keyboard;
    const hasText = text.trim().length > 0;
    const micWidth = useSharedValue(MIC_SIZE);

    useEffect(() => {
      micWidth.value = hasText
        ? withTiming(0, { duration: MIC_STEP_MS })
        : withSpring(MIC_SIZE, { dampingRatio: 0.65, duration: MIC_STEP_MS });
    }, [hasText, micWidth]);

    const micStyle = useAnimatedStyle(() => ({ width: micWidth.value }));
    /** Первый замер — уточнение, а не изменение: плавности ему не нужно. */
    const isMeasured = useRef(false);

    const style = useAnimatedStyle(() => ({
      transform: [{ translateY: -occludedBottom.value }],
    }));

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        const next = event.nativeEvent.layout.height;

        height.value =
          isMeasured.current && isSmooth
            ? withTiming(next, { duration: INSET_STEP_MS })
            : next;
        isMeasured.current = true;
      },
      [height, isSmooth],
    );

    return (
      <Animated.View style={[ss.bar, style]} onLayout={handleLayout}>
        <View style={[ss.field, { backgroundColor: palette.panel }]}>
          <TextInput
            multiline
            value={text}
            onChangeText={onChangeText}
            placeholder={"Сообщение"}
            placeholderTextColor={palette.textMuted}
            style={[ss.input, { color: palette.text }]}
          />
          <Pressable
            accessibilityLabel={"Отправить"}
            onPress={onSend}
            hitSlop={8}
            style={ss.send}
          >
            <Txt role={"title"} style={{ color: palette.accent }}>
              {"➤"}
            </Txt>
          </Pressable>
        </View>
        <Animated.View style={[ss.mic, micStyle]}>
          <Txt role={"title"}>{"🎙"}</Txt>
        </Animated.View>
      </Animated.View>
    );
  },
);

MultilineComposer.displayName = "MultilineComposer";

const ss = StyleSheet.create({
  bar: {
    alignItems: "flex-end",
    bottom: 0,
    flexDirection: "row",
    left: 0,
    padding: 8,
    position: "absolute",
    right: 0,
  },
  field: { borderRadius: 20, flex: 1 },
  input: {
    fontSize: 15,
    maxHeight: 120,
    minHeight: 40,
    paddingLeft: 14,
    paddingRight: 44,
    paddingVertical: 10,
  },
  mic: {
    alignItems: "center",
    height: MIC_SIZE,
    justifyContent: "center",
    overflow: "hidden",
  },
  send: { bottom: 9, position: "absolute", right: 12 },
});
