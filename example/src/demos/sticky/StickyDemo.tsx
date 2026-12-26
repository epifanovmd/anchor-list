import type {
  IAnchorListRef,
  IAnchorListRenderItemProps,
  IAnchorListStickyConfig,
} from "@epifanovmd/anchor-list";
import {
  AnchorList,
  useAnchorListState,
  useAnchorListValue,
} from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";

import type { ChatRowData } from "../../data";
import {
  AVATAR_SIZE,
  chatRowKey,
  chatRowType,
  createMessages,
  ESTIMATED_ROW_SIZE,
  MESSAGE_GAP,
  withDaySeparators,
} from "../../data";
import { ChatRow, PinnedAvatar } from "../../rows";
import { SettingsForm, toListProps, useSettings } from "../../settings";
import {
  ActionChip,
  DebugToggles,
  EdgePanel,
  Screen,
  Stat,
  StatRow,
  Toolbar,
  useAnimatedNumber,
  useBottomInset,
} from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import { STICKY_DEFAULTS, STICKY_SECTIONS } from "./sticky-settings";

const MESSAGE_COUNT = 1000;

/**
 * Стенд прилипания.
 *
 * Две кромки разом и по-разному: даты прилипают к верхней целиком, и следующая
 * выталкивает прежнюю; у нижней стоит только аватар, а сообщение остаётся на
 * месте. Панели сверху и снизу едут по кнопке — якоря обязаны ехать с ними.
 */
export const StickyDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(STICKY_DEFAULTS);
  const { values } = settings;
  const { hasDays, hasAvatars, hasOverlay, hasGroupLimits } = values;
  const listRef = useRef<IAnchorListRef>(null);
  const listState = useAnchorListState();
  const topAnchor = useAnchorListValue(listState, "activeStickyStartIndex");
  const bottomAnchor = useAnchorListValue(listState, "activeStickyEndIndex");
  const [{ rows, dayIndices, avatarIndices, groupStarts }] = useState(() =>
    withDaySeparators(createMessages(0, MESSAGE_COUNT)),
  );

  const safeArea = useBottomInset();
  const topOffset = useAnimatedNumber(values.topOffset);
  const bottomPanel = useAnimatedNumber(values.bottomPanel);
  const insetEnd = useDerivedValue(() => safeArea.value + bottomPanel.value);
  const panelHeight = useDerivedValue(() =>
    bottomPanel.value > 0 ? insetEnd.value : 0,
  );

  const sticky = useMemo(() => {
    const configs: IAnchorListStickyConfig<ChatRowData>[] = [];

    if (hasDays) {
      configs.push({ edge: "start", indices: dayIndices, offset: topOffset });
    }
    if (hasAvatars) {
      configs.push({
        // Отступ не задан: список подставит сюда свой `insetEnd`.
        edge: "end",
        groupStarts: hasGroupLimits ? groupStarts : undefined,
        indices: avatarIndices,
        mode: "offset",
        renderOverlay: hasOverlay
          ? item => <PinnedAvatar row={item} />
          : undefined,
        size: AVATAR_SIZE,
      });
    }

    return configs;
  }, [
    hasDays,
    hasAvatars,
    hasOverlay,
    hasGroupLimits,
    dayIndices,
    avatarIndices,
    groupStarts,
    topOffset,
  ]);

  const titleOf = (index: number | undefined): string => {
    const row = index === undefined ? undefined : rows[index];

    if (row?.type === "day") return row.day;

    return row?.type === "message" ? row.author : "—";
  };

  const renderItem = useCallback(
    ({
      item,
      stickyOffset,
      stickyPinned,
    }: IAnchorListRenderItemProps<ChatRowData>) => (
      <ChatRow
        row={item}
        withAvatar
        stickyOffset={stickyOffset}
        stickyPinned={stickyPinned}
      />
    ),
    [],
  );

  return (
    <Screen
      title={"Прилипание"}
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={STICKY_SECTIONS} settings={settings} />
          <DebugToggles channels={["sticky", "insets", "layout"]} />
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
              index: rows.length / 2,
            })
          }
        />
        <ActionChip
          title={"К концу"}
          onPress={() => listRef.current?.scrollToEnd({ animated: true })}
        />
      </Toolbar>
      <StatRow>
        <Stat label={"У верхней кромки"} value={titleOf(topAnchor)} />
        <Stat label={"У нижней кромки"} value={titleOf(bottomAnchor)} />
      </StatRow>
      <View style={ss.body}>
        <AnchorList
          {...toListProps(values)}
          key={String(values.recycleItems)}
          ref={listRef}
          data={rows}
          renderItem={renderItem}
          keyExtractor={chatRowKey}
          getItemType={chatRowType}
          estimatedItemSize={ESTIMATED_ROW_SIZE}
          gap={MESSAGE_GAP}
          sticky={sticky}
          state={listState}
          insetEnd={insetEnd}
          style={ss.list}
        />
        <EdgePanel edge={"top"} title={"Панель сверху"} height={topOffset} />
        <EdgePanel
          edge={"bottom"}
          title={"Панель снизу"}
          height={panelHeight}
        />
      </View>
    </Screen>
  );
};

StickyDemo.displayName = "StickyDemo";

const ss = StyleSheet.create({ body: { flex: 1 }, list: { flex: 1 } });
