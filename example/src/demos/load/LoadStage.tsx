import type {
  IAnchorListRef,
  IAnchorListRenderItemProps,
} from "@epifanovmd/anchor-list";
import { AnchorList, anchorListPerf } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";

import type { ChatRowData } from "../../data";
import {
  chatRowHeight,
  chatRowKey,
  chatRowType,
  createMessages,
  ESTIMATED_ROW_SIZE,
  MESSAGE_GAP,
  usePagedRange,
  withDaySeparators,
} from "../../data";
import { toListProps } from "../../settings";
import { ActionChip, Toolbar, useBottomInset } from "../../ui";
import { HeavyRow } from "./HeavyRow";
import type { ILoadSettings } from "./load-settings";
import { PerfPanel } from "./PerfPanel";
import { useAutoScroll } from "./useAutoScroll";
import { usePerfReport } from "./usePerfReport";

/** Перед первой строкой остаётся что подгружать. */
const FIRST_SEQ = 1000;
const PAGE_SIZE = 40;
const LOAD_DELAY_MS = 400;
const HOLD_POSITION = { data: true, size: true };

interface ILoadStageProps {
  settings: ILoadSettings;
}

/** Большой список, автопрокрутка и числа замера. */
export const LoadStage: FC<ILoadStageProps> = ({ settings }) => {
  const { itemCount, renderCostMs, hasStickyDays, isPaged } = settings;
  const listRef = useRef<IAnchorListRef>(null);
  const bottomInset = useBottomInset();
  const { report, restart } = usePerfReport();
  const { direction, toggle, stop } = useAutoScroll(
    listRef,
    settings.flingScreens,
  );
  const [initial] = useState({ from: FIRST_SEQ, to: FIRST_SEQ + itemCount });
  const { range, loadStart, loadEnd } = usePagedRange({
    delayMs: LOAD_DELAY_MS,
    initial,
    pageSize: PAGE_SIZE,
  });
  const { rows, dayIndices } = useMemo(
    () => withDaySeparators(createMessages(range.from, range.to)),
    [range],
  );

  const sticky = useMemo(
    () =>
      hasStickyDays
        ? [{ edge: "start" as const, indices: dayIndices }]
        : undefined,
    [hasStickyDays, dayIndices],
  );
  const renderItem = useCallback(
    ({ item }: IAnchorListRenderItemProps<ChatRowData>) => {
      anchorListPerf.count("renderItem");

      return <HeavyRow row={item} costMs={renderCostMs} />;
    },
    [renderCostMs],
  );

  return (
    <>
      <Toolbar>
        <ActionChip
          tone={direction === "down" ? "accent" : "neutral"}
          title={direction === "down" ? "Стоп" : "Вниз"}
          onPress={() => toggle("down")}
        />
        <ActionChip
          tone={direction === "up" ? "accent" : "neutral"}
          title={direction === "up" ? "Стоп" : "Вверх"}
          onPress={() => toggle("up")}
        />
        <ActionChip
          title={"К началу"}
          onPress={() => listRef.current?.scrollToOffset({ offset: 0 })}
        />
        <ActionChip
          title={"К концу"}
          onPress={() => listRef.current?.scrollToEnd()}
        />
        <ActionChip title={"Замер заново"} onPress={restart} />
      </Toolbar>
      <PerfPanel report={report} />
      <AnchorList
        {...toListProps(settings)}
        ref={listRef}
        data={rows}
        renderItem={renderItem}
        keyExtractor={chatRowKey}
        getItemType={chatRowType}
        getFixedItemSize={settings.hasKnownHeights ? chatRowHeight : undefined}
        estimatedItemSize={ESTIMATED_ROW_SIZE}
        gap={MESSAGE_GAP}
        sticky={sticky}
        maintainVisibleContentPosition={HOLD_POSITION}
        onStartReached={isPaged ? loadStart : undefined}
        onEndReached={isPaged ? loadEnd : undefined}
        onScrollBeginDrag={stop}
        insetEnd={bottomInset}
        style={ss.list}
      />
    </>
  );
};

LoadStage.displayName = "LoadStage";

const ss = StyleSheet.create({ list: { flex: 1 } });
