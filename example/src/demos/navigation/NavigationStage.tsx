import type {
  IAnchorListRef,
  IAnchorListRenderItemProps,
} from "@epifanovmd/anchor-list";
import {
  AnchorList,
  useAnchorListState,
  useAnchorListValue,
} from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";

import type { ChatRowData } from "../../data";
import {
  chatRowHeight,
  chatRowKey,
  chatRowType,
  createMessages,
  MESSAGE_GAP,
} from "../../data";
import { toListProps } from "../../settings";
import { ActionChip, Stat, StatRow, Toolbar, useBottomInset } from "../../ui";
import { HighlightedRow } from "./HighlightedRow";
import { listMemory } from "./list-memory";
import type { INavigationSettings } from "./navigation-settings";
import { createInitialScroll } from "./navigation-settings";

const ROW_COUNT = 1000;
/** Далёкая цель и та, под которой до конца меньше экрана. */
const TARGETS = [120, 800, ROW_COUNT - 3];
const STEPS = [-30, 30];

interface INavigationStageProps {
  settings: INavigationSettings;
  onReopen: () => void;
}

/** Список, по которому ездят. */
export const NavigationStage: FC<INavigationStageProps> = ({
  settings,
  onReopen,
}) => {
  const {
    target,
    isAnimated: animated,
    viewPosition,
    viewOffset,
    isHighlighted,
    highlightMs,
    highlightStyle,
  } = settings;
  const listRef = useRef<IAnchorListRef>(null);
  const listState = useAnchorListState();
  const bottomInset = useBottomInset();
  const [rows] = useState(() => createMessages(0, ROW_COUNT));
  const [initialScroll] = useState(() => createInitialScroll(settings));
  const [openedAt] = useState(() => Date.now());
  const [openMs, setOpenMs] = useState<number | undefined>(undefined);
  const firstVisible = useAnchorListValue(listState, "firstVisibleIndex") ?? 0;

  // Именно layout: его очистка идёт раньше, чем список отпустит свой ref.
  useLayoutEffect(
    () => (listRef.current ? listMemory.attach(listRef.current) : undefined),
    [],
  );

  const jumpTo = useCallback(
    (requested: number) => {
      const list = listRef.current;
      const index = Math.min(ROW_COUNT - 1, Math.max(0, requested));
      const options = {
        animated,
        highlight: isHighlighted && { duration: highlightMs },
        viewOffset,
        viewPosition,
      };

      if (target === "key") {
        list?.scrollToKey({ ...options, key: rows[index]!.key });
      } else if (target === "index") list?.scrollToIndex({ ...options, index });
      else {
        list?.scrollToOffset({
          animated,
          offset: list.getPositionAtIndex(index) ?? 0,
        });
      }
    },
    [
      animated,
      highlightMs,
      isHighlighted,
      rows,
      target,
      viewOffset,
      viewPosition,
    ],
  );

  const highlightVisible = useCallback(() => {
    const row = rows[firstVisible + 1];

    if (row) listRef.current?.highlightKey(row.key, { duration: highlightMs });
  }, [firstVisible, highlightMs, rows]);
  const clearHighlight = useCallback(
    () => listRef.current?.clearHighlight(),
    [],
  );
  const clearSizes = useCallback(() => {
    listMemory.sizes.clear();
    onReopen();
  }, [onReopen]);
  const handleLoad = useCallback(
    () => setOpenMs(Date.now() - openedAt),
    [openedAt],
  );

  const endSpace = useMemo(
    () => (settings.hasEndSpace ? { anchorIndex: ROW_COUNT - 1 } : undefined),
    [settings.hasEndSpace],
  );
  const renderItem = useCallback(
    ({ item }: IAnchorListRenderItemProps<ChatRowData>) => (
      <HighlightedRow row={item} variant={highlightStyle} />
    ),
    [highlightStyle],
  );

  return (
    <>
      <Toolbar>
        <ActionChip
          tone={"accent"}
          title={"Открыть заново"}
          onPress={onReopen}
        />
        <ActionChip title={"В начало"} onPress={() => jumpTo(0)} />
        <ActionChip
          title={"В конец"}
          onPress={() => listRef.current?.scrollToEnd({ animated })}
        />
        {TARGETS.map(index => (
          <ActionChip
            key={index}
            title={`К № ${index}`}
            onPress={() => jumpTo(index)}
          />
        ))}
        {STEPS.map(step => (
          <ActionChip
            key={step}
            title={step > 0 ? `+${step} строк` : `−${-step} строк`}
            onPress={() => jumpTo(firstVisible + step)}
          />
        ))}
      </Toolbar>
      <Toolbar>
        <ActionChip title={"Подсветить видимую"} onPress={highlightVisible} />
        <ActionChip title={"Погасить"} onPress={clearHighlight} />
        <ActionChip title={"Забыть размеры"} onPress={clearSizes} />
      </Toolbar>
      <StatRow>
        <Stat label={"Первая строка"} value={`№ ${firstVisible}`} />
        <Stat
          label={"Открылся за"}
          value={openMs === undefined ? "…" : `${openMs} мс`}
        />
        <Stat
          label={"Размеров в памяти"}
          value={String(listMemory.sizes.size)}
        />
      </StatRow>
      <AnchorList
        {...toListProps(settings)}
        ref={listRef}
        data={rows}
        renderItem={renderItem}
        keyExtractor={chatRowKey}
        getItemType={chatRowType}
        getFixedItemSize={settings.hasKnownHeights ? chatRowHeight : undefined}
        estimatedItemSize={settings.estimatedItemSize}
        sizeCache={settings.hasSizeCache ? listMemory.sizes : undefined}
        gap={MESSAGE_GAP}
        initialScroll={initialScroll}
        anchoredEndSpace={endSpace}
        onLoad={handleLoad}
        state={listState}
        insetEnd={bottomInset}
        style={ss.list}
      />
    </>
  );
};

NavigationStage.displayName = "NavigationStage";

const ss = StyleSheet.create({ list: { flex: 1 } });
