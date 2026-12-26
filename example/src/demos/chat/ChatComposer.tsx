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

import type { IKeyboardInset } from "../../ui";
import { Txt, useTheme } from "../../ui";
import { ComposerTargetBar } from "./ComposerTargetBar";
import type { IComposer } from "./useComposer";

/** Сколько едет отступ, когда меняется высота самой панели, мс. */
const INSET_STEP_MS = 200;
const MIC_SIZE = 40;
const MIC_STEP_MS = 250;

interface IChatComposerProps {
  keyboard: IKeyboardInset;
  /** Высота панели без безопасной зоны. */
  height: SharedValue<number>;
  composer: IComposer;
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
export const ChatComposer: FC<IChatComposerProps> = memo(
  ({ keyboard, height, composer, isSmooth }) => {
    const { palette } = useTheme();
    const { occludedBottom } = keyboard;
    const { text, target, setText, cancel, submit } = composer;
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
        <View
          pointerEvents={"none"}
          style={[
            ss.backdrop,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        />
        <View
          style={[
            ss.field,
            { backgroundColor: palette.panel, borderColor: palette.border },
          ]}
        >
          {target.type === "new" ? null : (
            <ComposerTargetBar target={target} onCancel={cancel} />
          )}
          <TextInput
            multiline
            value={text}
            onChangeText={setText}
            placeholder={"Сообщение"}
            placeholderTextColor={palette.textMuted}
            style={[ss.input, { color: palette.text }]}
          />
          <Pressable
            accessibilityLabel={"Отправить"}
            onPress={submit}
            hitSlop={8}
            style={ss.send}
          >
            <Txt role={"title"} style={{ color: palette.accent }}>
              {"➤"}
            </Txt>
          </Pressable>
        </View>
        <Animated.View style={[ss.mic, micStyle]}>
          <View style={[ss.micBody, { backgroundColor: palette.accent }]} />
          <View style={[ss.micStand, { borderColor: palette.accent }]} />
        </Animated.View>
      </Animated.View>
    );
  },
);

ChatComposer.displayName = "ChatComposer";

/** Ниже панели — безопасная зона: лента не должна просвечивать и там. */
const BACKDROP_OVERHANG = 400;

const ss = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    borderTopWidth: StyleSheet.hairlineWidth,
    bottom: -BACKDROP_OVERHANG,
  },
  bar: {
    alignItems: "flex-end",
    bottom: 0,
    flexDirection: "row",
    left: 0,
    padding: 8,
    position: "absolute",
    right: 0,
  },
  field: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, flex: 1 },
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
  // Фигурами: эмодзи микрофона на платформах разного размера.
  micBody: { borderRadius: 5, height: 15, width: 9 },
  micStand: {
    borderBottomLeftRadius: 9,
    borderBottomRightRadius: 9,
    borderTopWidth: 0,
    borderWidth: 1.5,
    height: 9,
    marginTop: -6,
    width: 17,
  },
  send: { bottom: 9, position: "absolute", right: 12 },
});
