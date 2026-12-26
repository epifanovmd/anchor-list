import type {
  IAnchorListRef,
  IAnchorListRenderItemProps,
  IAnchorListSnap,
  IAnchorListStickyConfig,
} from "@epifanovmd/anchor-list";
import { AnchorList } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";

import type { RailRowData } from "../../data";
import {
  ESTIMATED_CARD_WIDTH,
  GROUP_TAG_WIDTH,
  RAIL_HEIGHT,
  railRowKey,
  railRowType,
  railRowWidth,
} from "../../data";
import { PinnedRailTag, RailCard } from "../../rows";
import { SettingsForm, toListProps, useSettings } from "../../settings";
import {
  ActionChip,
  DebugToggles,
  Screen,
  Stat,
  StatRow,
  Toolbar,
  Txt,
} from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import { Carousel } from "./Carousel";
import { RAIL_DEFAULTS, RAIL_SECTIONS } from "./rail-settings";
import { useRailFeed } from "./useRailFeed";

const isMonth = (row: RailRowData): boolean => row.type === "month";

/**
 * Стенд горизонтальной оси.
 *
 * Те же механики, что и по вертикали: удержание при подгрузке слева, прилипание
 * к обеим кромкам, замер — только по ширине. И притяжение: лента встаёт на
 * карточку, а карусель листается по странице.
 */
export const RailDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(RAIL_DEFAULTS);
  const { values } = settings;
  const {
    snapTo,
    snapAlign: align,
    isOneAtATime: oneAtATime,
    snapToStart,
    snapToEnd,
    holdPosition,
    hasMonths,
    hasTags,
  } = values;
  const listRef = useRef<IAnchorListRef>(null);
  const feed = useRailFeed();
  const { rows, monthIndices, tagIndices, groupStarts } = feed;

  const snap = useMemo<IAnchorListSnap<RailRowData> | undefined>(
    () =>
      snapTo === "none"
        ? undefined
        : {
            align,
            oneAtATime,
            snapToEnd,
            snapToStart,
            to: snapTo === "item" ? "item" : isMonth,
          },
    [snapTo, align, oneAtATime, snapToStart, snapToEnd],
  );
  const hold = useMemo(
    () => ({ data: holdPosition, size: holdPosition }),
    [holdPosition],
  );
  const sticky = useMemo(() => {
    const configs: IAnchorListStickyConfig<RailRowData>[] = [];

    if (hasMonths) configs.push({ edge: "start", indices: monthIndices });
    if (hasTags) {
      configs.push({
        edge: "end",
        groupStarts,
        indices: tagIndices,
        mode: "offset",
        renderOverlay: item => <PinnedRailTag row={item} />,
        size: GROUP_TAG_WIDTH,
      });
    }

    return configs;
  }, [hasMonths, hasTags, monthIndices, tagIndices, groupStarts]);

  const renderItem = useCallback(
    ({
      item,
      stickyOffset,
      stickyPinned,
    }: IAnchorListRenderItemProps<RailRowData>) => (
      <RailCard
        row={item}
        withTag
        stickyOffset={stickyOffset}
        stickyPinned={stickyPinned}
      />
    ),
    [],
  );

  return (
    <Screen
      title={"Лента карточек"}
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={RAIL_SECTIONS} settings={settings} />
          <DebugToggles channels={["edges", "mvcp", "sticky", "layout"]} />
        </>
      }
    >
      <Toolbar>
        <ActionChip
          title={"К началу"}
          onPress={() =>
            listRef.current?.scrollToOffset({ animated: true, offset: 0 })
          }
        />
        <ActionChip
          title={"В середину"}
          onPress={() =>
            listRef.current?.scrollToIndex({
              animated: true,
              index: Math.floor(rows.length / 2),
            })
          }
        />
        <ActionChip
          title={"К концу"}
          onPress={() => listRef.current?.scrollToEnd({ animated: true })}
        />
      </Toolbar>
      <StatRow>
        <Stat
          label={"Загружены карточки"}
          value={`${feed.range.from}–${feed.range.to - 1}`}
        />
        <Stat
          label={"Подгрузка"}
          value={feed.isLoading ? "идёт" : "ждёт кромки"}
        />
      </StatRow>
      <View style={ss.stage}>
        <Txt role={"label"} style={ss.caption}>
          {"Лента"}
        </Txt>
        <AnchorList
          {...toListProps(values)}
          key={`${values.hasKnownWidths},${values.recycleItems}`}
          ref={listRef}
          horizontal
          data={rows}
          renderItem={renderItem}
          keyExtractor={railRowKey}
          getItemType={railRowType}
          getFixedItemSize={values.hasKnownWidths ? railRowWidth : undefined}
          estimatedItemSize={ESTIMATED_CARD_WIDTH}
          gap={values.gap}
          snap={snap}
          sticky={sticky}
          maintainVisibleContentPosition={hold}
          onStartReached={values.isPaged ? feed.loadStart : undefined}
          onStartReachedThreshold={0.4}
          onEndReached={values.isPaged ? feed.loadEnd : undefined}
          onEndReachedThreshold={0.4}
          style={ss.list}
        />
        <Txt role={"label"} style={ss.caption}>
          {"Карусель"}
        </Txt>
        <Carousel />
      </View>
    </Screen>
  );
};

RailDemo.displayName = "RailDemo";

const ss = StyleSheet.create({
  caption: { paddingBottom: 6, paddingHorizontal: 12, paddingTop: 14 },
  list: { height: RAIL_HEIGHT },
  stage: { flex: 1 },
});
