import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import type { LiveMessageStatus } from "./live-chat-data";

interface IMessageStatusProps {
  status: LiveMessageStatus;
  color: string;
}

/**
 * Статус своего сообщения: часы, одна галочка или две.
 *
 * Фигурами, а не символами: `✓` и `◷` берутся из системного шрифта, и на
 * Android они другого размера и наклона — часы и вовсе выходят точкой.
 */
export const MessageStatus: FC<IMessageStatusProps> = memo(
  ({ status, color }) => {
    if (status === "sending") {
      return (
        <View style={[ss.clock, { borderColor: color }]}>
          <View style={[ss.minute, { backgroundColor: color }]} />
          <View style={[ss.hour, { backgroundColor: color }]} />
        </View>
      );
    }

    return (
      <View style={ss.ticks}>
        <View style={[ss.tick, { borderColor: color }]} />
        {status === "read" ? (
          <View style={[ss.tick, ss.second, { borderColor: color }]} />
        ) : null}
      </View>
    );
  },
);

MessageStatus.displayName = "MessageStatus";

const ss = StyleSheet.create({
  clock: { borderRadius: 5, borderWidth: 1, height: 10, width: 10 },
  hour: { height: 1, left: 4, position: "absolute", top: 4, width: 2.5 },
  minute: { height: 3, left: 3.5, position: "absolute", top: 1.5, width: 1 },
  second: { marginLeft: 1 },
  // Две стороны прямоугольника, повёрнутые в галочку.
  tick: {
    borderBottomWidth: 1.3,
    borderRightWidth: 1.3,
    height: 9,
    marginBottom: 3,
    transform: [{ rotate: "40deg" }],
    width: 5,
  },
  ticks: { alignItems: "center", flexDirection: "row", paddingHorizontal: 2 },
});
