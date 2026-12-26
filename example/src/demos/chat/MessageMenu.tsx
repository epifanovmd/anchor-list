import type { FC } from "react";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, ZoomIn } from "react-native-reanimated";

import type { ChipTone } from "../../ui";
import { ActionChip, Txt, useTheme } from "../../ui";
import type { IChatMessage } from "./chat-message";

/** Что можно сделать с сообщением. */
export type MessageAction = "reply" | "react" | "edit" | "extend" | "remove";

const ACTIONS: readonly {
  value: MessageAction;
  title: string;
  tone?: ChipTone;
}[] = [
  { value: "reply", title: "Ответить" },
  { value: "react", title: "Реакция" },
  { value: "edit", title: "Изменить" },
  { value: "extend", title: "Удлинить текст" },
  { value: "remove", title: "Удалить", tone: "danger" },
];

interface IMessageMenuProps {
  message: IChatMessage;
  onSelect: (action: MessageAction, message: IChatMessage) => void;
  onClose: () => void;
}

/** Меню сообщения поверх ленты. */
export const MessageMenu: FC<IMessageMenuProps> = memo(
  ({ message, onSelect, onClose }) => {
    const { palette } = useTheme();

    return (
      <Animated.View
        entering={FadeIn.duration(120)}
        exiting={FadeOut.duration(120)}
        style={ss.backdrop}
      >
        <Pressable
          accessibilityLabel={"Закрыть меню"}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          entering={ZoomIn.duration(160)}
          style={[
            ss.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Txt role={"caption"} muted numberOfLines={2}>
            {`${message.author}: ${message.text}`}
          </Txt>
          <View style={ss.actions}>
            {ACTIONS.map(({ value, title, tone }) => (
              <ActionChip
                key={value}
                title={title}
                tone={tone}
                onPress={() => onSelect(value, message)}
              />
            ))}
          </View>
        </Animated.View>
      </Animated.View>
    );
  },
);

MessageMenu.displayName = "MessageMenu";

const ss = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  backdrop: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.18)",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: "0px 8px 32px rgba(0, 0, 0, 0.22)",
    gap: 12,
    padding: 16,
    width: "100%",
  },
});
