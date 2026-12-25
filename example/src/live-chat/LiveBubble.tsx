import { useAnchorListItemHighlight } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
} from "react-native-reanimated";

import { Txt, useTheme } from "../ui";
import type { ILiveMessage } from "./live-chat-data";
import { MessageStatus } from "./MessageStatus";

interface ILiveBubbleProps {
  message: ILiveMessage;
  /** Имя автора: у первого сообщения чужой группы. */
  withAuthor: boolean;
  onPress: (seq: number) => void;
  onReplyPress: (seq: number) => void;
}

/** Пузырь сообщения: цитата, вложение, текст, реакции, время и статус. */
export const LiveBubble: FC<ILiveBubbleProps> = memo(
  ({ message, withAuthor, onPress, onReplyPress }) => {
    const { palette, isDark } = useTheme();
    const { progress } = useAnchorListItemHighlight();
    const own = isDark ? "#2B5278" : "#DCF1FF";
    const base = message.own ? own : palette.bubble;
    // Мягче акцента: подписи и цитата на подсвеченном пузыре обязаны читаться.
    const lit = isDark ? "#35557F" : "#B5D3FF";
    const { seq, replyTo } = message;

    const highlight = useAnimatedStyle(() => ({
      backgroundColor: interpolateColor(progress.value, [0, 1], [base, lit]),
    }));

    const handlePress = useCallback(() => onPress(seq), [onPress, seq]);
    const handleReply = useCallback(() => {
      if (replyTo !== undefined) onReplyPress(replyTo);
    }, [onReplyPress, replyTo]);

    return (
      <Animated.View style={[ss.bubble, highlight]}>
        <Pressable onPress={handlePress}>
          {withAuthor ? (
            <Txt role={"caption"} style={{ color: palette.accent }}>
              {message.author}
            </Txt>
          ) : null}
          {replyTo === undefined ? null : (
            <Pressable
              onPress={handleReply}
              style={[ss.reply, { borderLeftColor: palette.accent }]}
            >
              <Txt role={"caption"} muted numberOfLines={1}>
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
          <Txt role={"body"}>{message.text}</Txt>
          <View style={ss.footer}>
            {message.reactions?.map(emoji => (
              <View
                key={emoji}
                style={[ss.reaction, { backgroundColor: palette.pill }]}
              >
                <Txt role={"caption"}>{`${emoji} 1`}</Txt>
              </View>
            ))}
            <Txt role={"caption"} muted style={ss.time}>
              {message.edited ? `изм. ${message.time}` : message.time}
            </Txt>
            {message.status ? (
              <MessageStatus
                status={message.status}
                color={palette.textMuted}
              />
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    );
  },
);

LiveBubble.displayName = "LiveBubble";

const ss = StyleSheet.create({
  bubble: {
    borderRadius: 14,
    maxWidth: "80%",
    minWidth: 84,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  footer: { alignItems: "center", flexDirection: "row", gap: 6 },
  media: { borderRadius: 8, marginVertical: 4, width: 220 },
  reaction: { borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  reply: { borderLeftWidth: 2, marginVertical: 3, paddingLeft: 6 },
  time: { marginLeft: "auto" },
});
