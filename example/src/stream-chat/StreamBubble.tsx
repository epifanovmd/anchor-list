import { useAnchorListItemReveal } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { Txt, useTheme } from "../ui";
import type { IStreamMessage } from "./stream-data";
import { COLLAPSED_LINES, isCollapsible } from "./stream-data";

interface IStreamBubbleProps {
  message: IStreamMessage;
  onToggle: (id: string) => void;
}

/**
 * Пузырь, который растёт вместе с текстом.
 *
 * Содержимое сразу итоговой высоты, а список открывает его постепенно. Низ
 * фона и подпись держатся видимой кромки — иначе до конца перехода пузырь был
 * бы срезан.
 */
export const StreamBubble: FC<IStreamBubbleProps> = memo(
  ({ message, onToggle }) => {
    const { palette, isDark } = useTheme();
    const { edgeStyle } = useAnchorListItemReveal();
    const own = isDark ? "#2B5278" : "#DCF1FF";
    const { id } = message;
    const backgroundColor = message.own ? own : palette.bubble;
    const collapsible = isCollapsible(message);

    const handlePress = useCallback(() => {
      if (collapsible) onToggle(id);
    }, [collapsible, onToggle, id]);

    return (
      <Pressable onPress={handlePress} style={ss.bubble}>
        {/* Верхние углы скругляет окно, нижние — сам фон, доезжающий вместе с
            кромкой. */}
        <View style={ss.window} pointerEvents={"none"}>
          <Animated.View
            style={[ss.background, { backgroundColor }, edgeStyle]}
          />
        </View>

        <View style={ss.body}>
          <Txt
            role={"body"}
            numberOfLines={
              collapsible && !message.isExpanded ? COLLAPSED_LINES : undefined
            }
          >
            {message.text}
          </Txt>
        </View>

        <Animated.View style={[ss.footer, { backgroundColor }, edgeStyle]}>
          <Txt role={"caption"} muted>
            {message.isStreaming
              ? "печатает…"
              : collapsible
                ? message.isExpanded
                  ? "Свернуть"
                  : "Показать целиком"
                : "12:30"}
          </Txt>
        </Animated.View>
      </Pressable>
    );
  },
);

StreamBubble.displayName = "StreamBubble";

const FOOTER_HEIGHT = 24;
const RADIUS = 14;
/** Запас фона за пределами ячейки: больше, чем строка может сжаться. */
const OVERHANG = 1500;

const ss = StyleSheet.create({
  // Выше пузыря: сжимаясь, он ещё длиннее своей ячейки, и фон обязан доставать
  // от верха до прежнего низа.
  background: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADIUS,
    bottom: OVERHANG,
    top: -OVERHANG,
  },
  body: { paddingHorizontal: 10, paddingTop: 6 },
  bubble: { maxWidth: "82%", minWidth: 120 },
  footer: {
    height: FOOTER_HEIGHT,
    // Закрывает собой строку, которая под ней ещё открывается.
    borderBottomLeftRadius: RADIUS,
    borderBottomRightRadius: RADIUS,
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  window: {
    ...StyleSheet.absoluteFill,
    borderTopLeftRadius: RADIUS,
    borderTopRightRadius: RADIUS,
    bottom: -OVERHANG,
    overflow: "hidden",
  },
});
