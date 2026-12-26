import type { IAnchorListRenderItemProps } from "@epifanovmd/anchor-list";
import { AnchorList } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { SettingsForm, toListProps, useSettings } from "../../settings";
import {
  ActionChip,
  DebugToggles,
  Screen,
  Toolbar,
  useAnimatedNumber,
  useBottomInset,
} from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import {
  APPEARANCE_DEFAULTS,
  APPEARANCE_SECTIONS,
} from "./appearance-settings";
import { Banner } from "./Banner";
import { EmptyTasks } from "./EmptyTasks";
import { Separator } from "./Separator";
import type { ITask } from "./task";
import { areTasksEqual, createTasks, taskKey } from "./task";
import { TaskRow } from "./TaskRow";

const COLORS = ["#2F6FED", "#12805C", "#C2571A", "#8E5BF0"];
/** Зазор перед каждой третьей строкой, pt. */
const WIDE_GAP = 32;
const ESTIMATED_ROW_SIZE = 74;

const HEADER = (
  <Banner title={"Шапка"} text={"Едет вместе со строками и входит в контент"} />
);
const FOOTER = (
  <Banner title={"Подвал"} text={"Стоит после последней строки"} />
);

/**
 * Стенд оформления: из чего складывается список помимо строк.
 *
 * Шапка, подвал, заглушка, разделители и все виды отступов — и состояние самой
 * строки: что с ним происходит, когда ячейку перерабатывают или данные
 * приходят новыми объектами.
 */
export const AppearanceDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(APPEARANCE_DEFAULTS);
  const { values } = settings;
  const { itemCount, gap } = values;
  const [tasks, setTasks] = useState(() => createTasks(itemCount));
  const [colorIndex, setColorIndex] = useState(0);
  const bottomInset = useBottomInset();
  const translate = useAnimatedNumber(values.translate);

  useEffect(() => setTasks(createTasks(itemCount)), [itemCount]);

  const recreate = useCallback(
    () => setTasks(current => current.map(task => ({ ...task }))),
    [],
  );
  const recolor = useCallback(
    () => setColorIndex(index => (index + 1) % COLORS.length),
    [],
  );
  const getItemGap = useCallback(
    (_task: ITask, index: number) => (index % 3 === 0 ? WIDE_GAP : gap),
    [gap],
  );
  const renderItem = useCallback(
    ({ item, extraData }: IAnchorListRenderItemProps<ITask>) => (
      <TaskRow task={item} color={extraData as string} />
    ),
    [],
  );

  return (
    <Screen
      title={"Оформление списка"}
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={APPEARANCE_SECTIONS} settings={settings} />
          <DebugToggles channels={["layout"]} />
        </>
      }
    >
      <Toolbar>
        <ActionChip title={"Сменить цвет (extraData)"} onPress={recolor} />
        <ActionChip
          title={"Те же данные новыми объектами"}
          onPress={recreate}
        />
      </Toolbar>
      <View style={ss.body}>
        <AnchorList
          {...toListProps(values)}
          key={String(values.recycleItems)}
          data={tasks}
          extraData={COLORS[colorIndex]}
          renderItem={renderItem}
          keyExtractor={taskKey}
          itemsAreEqual={values.comparesByValue ? areTasksEqual : undefined}
          estimatedItemSize={ESTIMATED_ROW_SIZE}
          gap={gap}
          getItemGap={values.hasOwnGaps ? getItemGap : undefined}
          headerGap={values.edgeGap}
          footerGap={values.edgeGap}
          alignItemsAtEnd={values.alignItemsAtEnd}
          contentContainerStyle={{ paddingVertical: values.padding }}
          contentTranslate={translate}
          ListHeaderComponent={values.hasHeader ? HEADER : undefined}
          ListFooterComponent={values.hasFooter ? FOOTER : undefined}
          ListEmptyComponent={EmptyTasks}
          ItemSeparatorComponent={values.hasSeparators ? Separator : undefined}
          insetEnd={bottomInset}
          style={ss.list}
        />
      </View>
    </Screen>
  );
};

AppearanceDemo.displayName = "AppearanceDemo";

const ss = StyleSheet.create({
  body: { flex: 1, overflow: "hidden" },
  list: { flex: 1 },
});
