import {
  useAnchorListItemHighlight,
  useAnchorListItemReveal,
} from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
} from "react-native-reanimated";

import { Txt, useTheme } from "../../ui";
import type { IChatMessage } from "./chat-message";
import { COLLAPSED_LINES, isCollapsible } from "./chat-message";
import { ChatBubbleFooter } from "./ChatBubbleFooter";

interface IChatBubbleProps {
  message: IChatMessage;
  /** Имя автора: у первого сообщения чужой группы. */
  withAuthor: boolean;
  onPress: (message: IChatMessage) => void;
  onLongPress: (message: IChatMessage) => void;
  onReplyPress: (seq: number) => void;
}

/**
 * Пузырь сообщения.
 *
 * Содержимое сразу итоговой высоты, а список открывает его постепенно. Фон и
 * подвал держатся видимой кромки — иначе до конца перехода низ пузыря был бы
 * срезан.
 */
export const ChatBubble: FC<IChatBubbleProps> = memo(
  ({ message, withAuthor, onPress, onLongPress, onReplyPress }) => {
    const { palette } = useTheme();
    const { progress } = useAnchorListItemHighlight();
    const { edgeStyle } = useAnchorListItemReveal();
    const base = message.own ? palette.own : palette.bubble;
    const lit = palette.accentSoft;
    const { replyTo } = message;

    const highlight = useAnimatedStyle(() => ({
      backgroundColor: interpolateColor(progress.value, [0, 1], [base, lit]),
    }));
    const outline = useAnimatedStyle(() => ({ opacity: progress.value }));

    const handlePress = useCallback(() => onPress(message), [onPress, message]);
    const handleLongPress = useCallback(
      () => onLongPress(message),
      [onLongPress, message],
    );
    const handleReply = useCallback(() => {
      if (replyTo !== undefined) onReplyPress(replyTo);
    }, [onReplyPress, replyTo]);

    return (
      <Pressable
        onPress={handlePress}
        onLongPress={handleLongPress}
        style={ss.bubble}
      >
        {/* Верхние углы скругляет окно, нижние — сам фон, доезжающий вместе с
            кромкой. */}
        <View style={ss.window} pointerEvents={"none"}>
          <Animated.View style={[ss.background, highlight, edgeStyle]} />
        </View>

        <View style={ss.body}>
          {withAuthor ? (
            <Txt
              role={"caption"}
              style={[ss.author, { color: palette.accent }]}
            >
              {message.author}
            </Txt>
          ) : null}
          {replyTo === undefined ? null : (
            <Pressable
              onPress={handleReply}
              style={[
                ss.reply,
                {
                  backgroundColor: palette.accentSoft,
                  borderLeftColor: palette.accent,
                },
              ]}
            >
              <Txt role={"caption"} numberOfLines={1}>
                {`Ответ на сообщение ${replyTo}`}
              </Txt>
            </Pressable>
          )}
          {message.mediaRatio === undefined ? null : (
            <View
              style={[
                ss.media,
                {
                  aspectRatio: message.mediaRatio,
                  backgroundColor: palette.border,
                },
              ]}
            />
          )}
          <Txt
            role={"body"}
            numberOfLines={
              isCollapsible(message) && !message.isExpanded
                ? COLLAPSED_LINES
                : undefined
            }
          >
            {message.text}
          </Txt>
        </View>

        <Animated.View style={[ss.footer, highlight, edgeStyle]}>
          <ChatBubbleFooter message={message} />
        </Animated.View>
        <Animated.View
          pointerEvents={"none"}
          style={[ss.outline, { borderColor: palette.accent }, outline]}
        />
      </Pressable>
    );
  },
);

ChatBubble.displayName = "ChatBubble";

const RADIUS = 16;
/** Запас фона за пределами ячейки: больше, чем строка может сжаться. */
const OVERHANG = 1500;

const ss = StyleSheet.create({
  author: { fontWeight: "600" },
  // Выше пузыря: сжимаясь, он ещё длиннее своей ячейки, и фон обязан доставать
  // от верха до прежнего низа.
  background: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADIUS,
    bottom: OVERHANG,
    top: -OVERHANG,
  },
  body: { paddingHorizontal: 12, paddingTop: 7 },
  bubble: { maxWidth: "80%", minWidth: 96 },
  // Закрывает собой строку, которая под ней ещё открывается.
  footer: {
    borderBottomLeftRadius: RADIUS,
    borderBottomRightRadius: RADIUS,
    paddingHorizontal: 12,
  },
  media: { borderRadius: 10, marginVertical: 4, width: 220 },
  outline: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADIUS,
    borderWidth: 1.5,
  },
  reply: {
    borderLeftWidth: 3,
    borderRadius: 6,
    marginVertical: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  window: {
    ...StyleSheet.absoluteFill,
    borderTopLeftRadius: RADIUS,
    borderTopRightRadius: RADIUS,
    bottom: -OVERHANG,
    overflow: "hidden",
  },
});
