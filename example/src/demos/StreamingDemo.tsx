import type {
  IAnchorListRef,
  IAnchorListRenderItemProps,
  IAnchorListStickyConfig,
} from "@epifanovmd/anchor-list";
import { AnchorList } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";

import { JumpToEndButton } from "../rows";
import type { StreamRowData } from "../stream-chat";
import {
  BOT_AVATAR_SIZE,
  BOT_NAME,
  StreamRow,
  streamRowKey,
  streamRowType,
  useStreamChat,
} from "../stream-chat";
import {
  ActionChip,
  Avatar,
  ChipRow,
  Screen,
  ToggleRow,
  useBottomInset,
} from "../ui";

const HOLD_POSITION = { data: true, size: true };
const STICK_TO_END = { onlyWhenAtEnd: true, animated: true };
const INITIAL_SCROLL = { type: "end" } as const;
/** Новый чат: контент короче экрана и прижат к низу. */
const SHORT_LENGTH = 2;

interface IStreamingDemoProps {
  onBack: () => void;
}

/**
 * Стенд стриминга и смены размеров.
 *
 * Ответ бота растёт по частям у конца ленты, длинные сообщения раскрываются по
 * нажатию. Смотреть: низ растущего ответа стоит, соседи едут плавно, а
 * отлистанная вверх лента не двигается вовсе.
 */
export const StreamingDemo: FC<IStreamingDemoProps> = ({ onBack }) => {
  const listRef = useRef<IAnchorListRef>(null);
  const chat = useStreamChat();
  const { rows, dayIndices, botIndices, isStreaming, ask, stop, toggle } = chat;
  const { reset, removeOne, insertOne } = chat;
  const [isSmooth, setSmooth] = useState(true);
  const isAtEnd = useSharedValue(true);
  const bottomInset = useBottomInset();

  const sharedValues = useMemo(
    () => ({ isWithinMaintainScrollAtEndThreshold: isAtEnd }),
    [isAtEnd],
  );
  const sticky = useMemo<IAnchorListStickyConfig<StreamRowData>[]>(
    () => [
      { edge: "start", indices: dayIndices },
      {
        edge: "end",
        groupStarts: botIndices,
        indices: botIndices,
        mode: "offset",
        renderOverlay: () => (
          <View style={ss.avatar}>
            <Avatar name={BOT_NAME} size={BOT_AVATAR_SIZE} />
          </View>
        ),
        size: BOT_AVATAR_SIZE,
      },
    ],
    [dayIndices, botIndices],
  );
  const renderItem = useCallback(
    ({
      item,
      stickyOffset,
      stickyPinned,
    }: IAnchorListRenderItemProps<StreamRowData>) => (
      <StreamRow
        row={item}
        stickyOffset={stickyOffset}
        stickyPinned={stickyPinned}
        onToggle={toggle}
      />
    ),
    [toggle],
  );

  const handleAsk = useCallback(() => {
    if (isStreaming) stop();
    else ask();
  }, [isStreaming, ask, stop]);
  const handleShort = useCallback(() => reset(SHORT_LENGTH), [reset]);
  const handleLong = useCallback(() => reset(), [reset]);
  /** Сообщение посреди экрана: правки видны, где бы лента ни стояла. */
  const getMiddleId = useCallback(() => {
    const range = listRef.current?.getVisibleRange();

    if (!range) return undefined;

    const middle = Math.ceil((range.start + range.end) / 2);
    const row = rows.slice(middle).find(({ type }) => type === "message");

    return row?.key;
  }, [rows]);
  const handleRemove = useCallback(() => {
    const id = getMiddleId();

    if (id !== undefined) removeOne(id);
  }, [getMiddleId, removeOne]);
  const handleInsert = useCallback(() => {
    const id = getMiddleId();

    if (id !== undefined) insertOne(id);
  }, [getMiddleId, insertOne]);
  const handleJump = useCallback(
    () => listRef.current?.scrollToEnd({ animated: true }),
    [],
  );

  return (
    <Screen title={"Стриминг и размеры"} onBack={onBack}>
      <View style={ss.controls}>
        <ChipRow>
          <ActionChip
            title={isStreaming ? "■ Остановить" : "▶ Спросить"}
            onPress={handleAsk}
          />
          <ActionChip title={"Новый чат"} onPress={handleShort} />
          <ActionChip title={"Длинный чат"} onPress={handleLong} />
          <ActionChip title={"Удалить"} onPress={handleRemove} />
          <ActionChip title={"Вставить"} onPress={handleInsert} />
        </ChipRow>
        <ToggleRow
          title={"Плавно менять размер"}
          value={isSmooth}
          onChange={setSmooth}
        />
      </View>

      <View style={ss.body}>
        <AnchorList
          ref={listRef}
          data={rows}
          renderItem={renderItem}
          keyExtractor={streamRowKey}
          getItemType={streamRowType}
          estimatedItemSize={90}
          gap={8}
          alignItemsAtEnd
          animateItemResize={isSmooth}
          initialScroll={INITIAL_SCROLL}
          maintainScrollAtEnd={STICK_TO_END}
          maintainVisibleContentPosition={HOLD_POSITION}
          sticky={sticky}
          insetEnd={bottomInset}
          sharedValues={sharedValues}
          recycleItems
          style={ss.list}
        />
        <JumpToEndButton
          bottomInset={bottomInset}
          isAtEnd={isAtEnd}
          onPress={handleJump}
        />
      </View>
    </Screen>
  );
};

StreamingDemo.displayName = "StreamingDemo";

const ss = StyleSheet.create({
  avatar: { paddingLeft: 8 },
  body: { flex: 1 },
  controls: { gap: 6, paddingBottom: 6, paddingHorizontal: 12 },
  list: { flex: 1 },
});
