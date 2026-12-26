import type {
  IAnchorListRenderItemProps,
  IAnchorListViewabilityPair,
} from "@epifanovmd/anchor-list";
import { AnchorList, useAnchorListState } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";

import type { ChatRowData } from "../../data";
import {
  chatRowKey,
  chatRowType,
  createMessages,
  ESTIMATED_ROW_SIZE,
  MESSAGE_GAP,
  withDaySeparators,
} from "../../data";
import { SettingsForm, toListProps, useSettings } from "../../settings";
import {
  DebugToggles,
  EdgePanel,
  Screen,
  Segmented,
  useAnimatedNumber,
  useBottomInset,
} from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import { FadingRow } from "./FadingRow";
import { ReactStatePanel } from "./ReactStatePanel";
import { SignalsPanel } from "./SignalsPanel";
import { STATE_DEFAULTS, STATE_SECTIONS } from "./state-settings";
import { useStateSignals } from "./useStateSignals";

const MESSAGE_COUNT = 400;

type StateSource = "signals" | "react";

const SOURCES = [
  { value: "signals", title: "UI-поток" },
  { value: "react", title: "React" },
] as const;

/**
 * Стенд состояния и видимости.
 *
 * Одно и то же состояние двумя путями: `sharedValues` меняются каждым кадром и
 * не стоят ни одного рендера, `state` перерисовывает подписчика — счётчик на
 * панели показывает, во сколько это обходится. Строки у кромок гаснут по доле,
 * которая видна, — и под панелью снизу тоже.
 */
export const StateDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(STATE_DEFAULTS);
  const { values } = settings;
  const { isFading, visiblePercent, coversViewport, minimumViewTime } = values;
  const listState = useAnchorListState();
  const signals = useStateSignals();
  const [source, setSource] = useState<StateSource>("signals");
  const [viewableCount, setViewableCount] = useState(0);
  const [{ rows, dayIndices }] = useState(() =>
    withDaySeparators(createMessages(0, MESSAGE_COUNT)),
  );

  const safeArea = useBottomInset();
  const bottomPanel = useAnimatedNumber(values.bottomPanel);
  const insetEnd = useDerivedValue(() => safeArea.value + bottomPanel.value);
  const panelHeight = useDerivedValue(() =>
    bottomPanel.value > 0 ? insetEnd.value : 0,
  );

  const viewabilityPairs = useMemo<IAnchorListViewabilityPair<ChatRowData>[]>(
    () => [
      {
        config: {
          minimumViewTime,
          ...(coversViewport
            ? { viewAreaCoveragePercentThreshold: visiblePercent }
            : { itemVisiblePercentThreshold: visiblePercent }),
        },
        onViewableItemsChanged: ({ viewableItems }) =>
          setViewableCount(viewableItems.length),
      },
    ],
    [coversViewport, minimumViewTime, visiblePercent],
  );
  const sticky = useMemo(
    () => [{ edge: "start" as const, indices: dayIndices }],
    [dayIndices],
  );
  const renderItem = useCallback(
    ({ item }: IAnchorListRenderItemProps<ChatRowData>) => (
      <FadingRow row={item} fade={isFading} />
    ),
    [isFading],
  );

  return (
    <Screen
      title={"Состояние и видимость"}
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={STATE_SECTIONS} settings={settings} />
          <DebugToggles channels={["view", "edges", "layout", "insets"]} />
        </>
      }
    >
      <View style={ss.source}>
        <Segmented options={SOURCES} value={source} onChange={setSource} />
      </View>
      {source === "signals" ? (
        <SignalsPanel signals={signals} />
      ) : (
        <ReactStatePanel state={listState} viewableCount={viewableCount} />
      )}
      <View style={ss.body}>
        <AnchorList
          {...toListProps(values)}
          key={String(values.recycleItems)}
          data={rows}
          renderItem={renderItem}
          keyExtractor={chatRowKey}
          getItemType={chatRowType}
          estimatedItemSize={ESTIMATED_ROW_SIZE}
          gap={MESSAGE_GAP}
          sticky={sticky}
          sharedValues={signals}
          state={listState}
          viewabilityPairs={viewabilityPairs}
          onStartReachedThreshold={values.startThreshold}
          onEndReachedThreshold={values.endThreshold}
          insetEnd={insetEnd}
          style={ss.list}
        />
        <EdgePanel
          edge={"bottom"}
          title={"Строки под панелью не видны"}
          height={panelHeight}
        />
      </View>
    </Screen>
  );
};

StateDemo.displayName = "StateDemo";

const ss = StyleSheet.create({
  body: { flex: 1, marginTop: 8 },
  list: { flex: 1 },
  source: { paddingHorizontal: 12, paddingVertical: 4 },
});
