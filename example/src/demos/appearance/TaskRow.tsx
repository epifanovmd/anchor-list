import { useAnchorListItemState } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo, useCallback, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Txt, useTheme } from "../../ui";
import type { ITask } from "./task";
import { TaskCounter } from "./TaskCounter";

interface ITaskRowProps {
  task: ITask;
  /** Цвет, доходящий до строк через `extraData`. */
  color: string;
}

const increment = (value: number) => value + 1;

/**
 * Строка с двумя счётчиками.
 *
 * Разница видна с переработкой ячеек: счётчик в `useState` достаётся чужой
 * задаче, занявшей ту же ячейку, а `useAnchorListItemState` привязан к своей.
 */
export const TaskRow: FC<ITaskRowProps> = memo(({ task, color }) => {
  const { palette } = useTheme();
  const [own, setOwn] = useAnchorListItemState(0);
  const [plain, setPlain] = useState(0);
  const renders = useRef(0);

  renders.current++;

  const countOwn = useCallback(() => setOwn(increment), [setOwn]);
  const countPlain = useCallback(() => setPlain(increment), []);

  return (
    <View style={[ss.row, { backgroundColor: palette.bubble }]}>
      <View style={[ss.stripe, { backgroundColor: color }]} />
      <Txt role={"label"}>{task.title}</Txt>
      <View style={ss.counters}>
        <TaskCounter
          title={"Строки"}
          value={own}
          color={palette.success}
          onPress={countOwn}
        />
        <TaskCounter
          title={"useState"}
          value={plain}
          color={palette.danger}
          onPress={countPlain}
        />
        <Txt role={"caption"} muted style={ss.renders}>
          {`рендер ${renders.current}`}
        </Txt>
      </View>
    </View>
  );
});

TaskRow.displayName = "TaskRow";

const ss = StyleSheet.create({
  counters: { alignItems: "center", flexDirection: "row", gap: 8 },
  renders: { marginLeft: "auto" },
  row: {
    borderRadius: 12,
    gap: 8,
    marginHorizontal: 12,
    overflow: "hidden",
    paddingLeft: 18,
    paddingRight: 12,
    paddingVertical: 10,
  },
  stripe: { bottom: 0, left: 0, position: "absolute", top: 0, width: 5 },
});
