import type { FC } from "react";
import { memo, useCallback, useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import type { IKeyboardInset } from "../ui";
import { Txt, useTheme } from "../ui";

interface ILiveComposerProps {
  keyboard: IKeyboardInset;
  /** Высота панели без безопасной зоны: растёт вместе с текстом. */
  height: SharedValue<number>;
  onSend: (text: string) => void;
}

/**
 * Панель ввода: растёт с текстом и едет вместе с клавиатурой.
 *
 * Высоту она отдаёт сама — от неё считается нижний отступ списка, и лента
 * поднимается ровно на выросшую строку.
 */
export const LiveComposer: FC<ILiveComposerProps> = memo(
  ({ keyboard, height, onSend }) => {
    const { palette } = useTheme();
    const [text, setText] = useState("");
    const { occludedBottom, keyboardHeight } = keyboard;

    const style = useAnimatedStyle(() => ({
      paddingBottom: occludedBottom.value - keyboardHeight.value,
      transform: [{ translateY: -keyboardHeight.value }],
    }));

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        height.value = event.nativeEvent.layout.height;
      },
      [height],
    );
    const handleSend = useCallback(() => {
      const trimmed = text.trim();

      if (!trimmed) return;
      onSend(trimmed);
      setText("");
    }, [onSend, text]);

    return (
      <Animated.View
        style={[
          ss.bar,
          style,
          { backgroundColor: palette.surface, borderTopColor: palette.border },
        ]}
      >
        <View style={ss.row} onLayout={handleLayout}>
          <TextInput
            multiline
            value={text}
            onChangeText={setText}
            placeholder={"Сообщение"}
            placeholderTextColor={palette.textMuted}
            style={[
              ss.input,
              { backgroundColor: palette.bubble, color: palette.text },
            ]}
          />
          <Pressable onPress={handleSend} hitSlop={8} style={ss.send}>
            <Txt role={"title"} style={{ color: palette.accent }}>
              {"➤"}
            </Txt>
          </Pressable>
        </View>
      </Animated.View>
    );
  },
);

LiveComposer.displayName = "LiveComposer";

const ss = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
  },
  input: {
    borderRadius: 18,
    flex: 1,
    fontSize: 15,
    maxHeight: 120,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  row: {
    alignItems: "flex-end",
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  send: { paddingBottom: 7, paddingHorizontal: 6 },
});
