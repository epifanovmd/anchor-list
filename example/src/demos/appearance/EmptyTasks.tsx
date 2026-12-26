import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { Txt } from "../../ui";

/** Список без задач: занимает место, оставшееся от шапки и подвала. */
export const EmptyTasks: FC = memo(() => (
  <View style={ss.block}>
    <Txt role={"title"}>{"Задач нет"}</Txt>
    <Txt role={"caption"} muted>
      {"Выберите число строк в настройках"}
    </Txt>
  </View>
));

EmptyTasks.displayName = "EmptyTasks";

const ss = StyleSheet.create({
  block: { alignItems: "center", flex: 1, gap: 4, justifyContent: "center" },
});
