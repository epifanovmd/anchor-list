import type {
  IAnchorListRef,
  IAnchorListRenderItemProps,
} from "@epifanovmd/anchor-list";
import { AnchorList } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";

import { useDelayedLoad } from "../../data";
import { toListProps } from "../../settings";
import { useBottomInset } from "../../ui";
import type { HoldOperation, HoldPlace } from "./hold-operations";
import { isInsertion, resolveRange } from "./hold-operations";
import type { IHoldRow } from "./hold-rows";
import { holdRowHeight, holdRowKey, toggleHeight } from "./hold-rows";
import type { IHoldSettings } from "./hold-settings";
import { pickWitness } from "./hold-view";
import type { HoldJump } from "./HoldControls";
import { HoldControls } from "./HoldControls";
import { HoldRow } from "./HoldRow";
import { HoldStats } from "./HoldStats";
import { readView } from "./read-view";
import { RowRegistry } from "./row-registry";
import { useHoldRows } from "./useHoldRows";
import { useSeries } from "./useSeries";
import { useWitness } from "./useWitness";

const COUNTS = [1, 5, 20];
const PAGE_SIZE = 20;

interface IHoldStageProps {
  settings: IHoldSettings;
}

const isEven = ({ seq }: IHoldRow): boolean => seq % 2 === 0;

/** Список стенда и операции над ним. */
export const HoldStage: FC<IHoldStageProps> = ({ settings }) => {
  const {
    holdData,
    holdSize,
    isAnchorLimited,
    stickToEnd,
    isStickAnimated,
    resizeMs,
    isPaged,
    loadDelayMs,
  } = settings;
  const listRef = useRef<IAnchorListRef>(null);
  const bottomInset = useBottomInset();
  const [registry] = useState(() => new RowRegistry());
  const { rows, preview, apply, change, remove } = useHoldRows(
    settings.historyLength,
  );
  const witness = useWitness(registry);
  const { watch, cancel } = witness;
  const [place, setPlace] = useState<HoldPlace>("above");
  const [countIndex, setCountIndex] = useState(1);
  const count = COUNTS[countIndex]!;

  const run = useCallback(
    (operation: HoldOperation, at: HoldPlace) => {
      const list = listRef.current;

      if (!list) return;

      const view = readView(list, rows.length);
      const range = resolveRange({
        view,
        place: at,
        count,
        isInsertion: isInsertion(operation),
      });
      const isAtEnd = stickToEnd && list.getScrollAnchor()?.atEnd === true;

      watch(pickWitness(rows, preview(operation, range), view, isAtEnd), () =>
        apply(operation, range),
      );
    },
    [rows, count, stickToEnd, watch, preview, apply],
  );
  const runHere = useCallback(
    (operation: HoldOperation) => run(operation, place),
    [run, place],
  );
  const series = useSeries(run);

  const handleCountChange = useCallback(
    () => setCountIndex(index => (index + 1) % COUNTS.length),
    [],
  );
  const handleJump = useCallback(
    (jump: HoldJump) => {
      cancel();
      if (jump === "end") listRef.current?.scrollToEnd({ animated: true });
      else {
        listRef.current?.scrollToIndex({
          animated: true,
          index: jump === "start" ? 0 : Math.floor(rows.length / 2),
        });
      }
    },
    [cancel, rows.length],
  );

  const older = useDelayedLoad(
    () => apply("insert", { at: 0, count: PAGE_SIZE }),
    loadDelayMs,
  );
  const newer = useDelayedLoad(
    () => apply("insert", { at: rows.length, count: PAGE_SIZE }),
    loadDelayMs,
  );

  const holdPosition = useMemo(
    () => ({
      data: holdData,
      size: holdSize,
      shouldRestorePosition: isAnchorLimited ? isEven : undefined,
    }),
    [holdData, holdSize, isAnchorLimited],
  );
  const stick = useMemo(
    () =>
      stickToEnd
        ? { onlyWhenAtEnd: true, animated: isStickAnimated }
        : undefined,
    [stickToEnd, isStickAnimated],
  );
  const resize = useMemo(
    () => (resizeMs > 0 ? { duration: resizeMs } : false),
    [resizeMs],
  );

  const handlePress = useCallback(
    (key: string) => change(key, toggleHeight),
    [change],
  );
  const renderItem = useCallback(
    ({ item, extraData }: IAnchorListRenderItemProps<IHoldRow>) => (
      <HoldRow
        row={item}
        isWitness={item.key === extraData}
        registry={registry}
        onPress={handlePress}
        onLongPress={remove}
      />
    ),
    [registry, handlePress, remove],
  );

  return (
    <>
      <HoldControls
        place={place}
        count={count}
        series={series}
        onPlaceChange={setPlace}
        onCountChange={handleCountChange}
        onRun={runHere}
        onJump={handleJump}
      />
      <HoldStats
        witness={witness}
        total={rows.length}
        isLoading={older.isLoading || newer.isLoading}
      />
      <AnchorList
        {...toListProps(settings)}
        ref={listRef}
        data={rows}
        extraData={witness.key}
        renderItem={renderItem}
        keyExtractor={holdRowKey}
        getFixedItemSize={settings.hasKnownHeights ? holdRowHeight : undefined}
        estimatedItemSize={settings.estimatedItemSize}
        gap={settings.gap}
        alignItemsAtEnd={settings.alignItemsAtEnd}
        animateItemResize={resize}
        maintainVisibleContentPosition={holdPosition}
        maintainScrollAtEnd={stick}
        onStartReached={isPaged ? older.load : undefined}
        onEndReached={isPaged ? newer.load : undefined}
        onScrollBeginDrag={cancel}
        insetEnd={bottomInset}
        style={ss.list}
      />
    </>
  );
};

HoldStage.displayName = "HoldStage";

const ss = StyleSheet.create({ list: { flex: 1 } });
