import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { Txt } from "../../ui";

/** Чат без сообщений. */
export const ChatEmpty: FC = memo(() => (
  <View style={ss.block}>
    <Txt role={"title"}>{"Сообщений пока нет"}</Txt>
    <Txt role={"caption"} muted>
      {"Напишите первым или нажмите «+1»"}
    </Txt>
  </View>
));

ChatEmpty.displayName = "ChatEmpty";

const ss = StyleSheet.create({
  block: { alignItems: "center", flex: 1, gap: 4, justifyContent: "center" },
});
