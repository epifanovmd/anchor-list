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

import type { LiveChatRowData } from "../live-chat";
import {
  LIVE_ESTIMATED_SIZE,
  LiveChatRow,
  liveRowGap,
  liveRowKey,
  liveRowType,
  MultilineComposer,
  useLiveChat,
} from "../live-chat";
import { JumpToEndButton } from "../rows";
import {
  ActionChip,
  ChipRow,
  Screen,
  ToggleRow,
  useKeyboardInset,
} from "../ui";

/** Свёрнутая панель: одна строка поля и её отступы. */
const COMPOSER_HEIGHT = 56;
const HOLD_POSITION = { data: true, size: true };
const STICK_TO_END = { onlyWhenAtEnd: true, animated: true };
const INITIAL_SCROLL = { type: "end" } as const;
const LINES = ["первая строка", "вторая", "третья", "четвёртая", "пятая"];

interface ISendCollapseDemoProps {
  onBack: () => void;
}

/**
 * Стенд отправки многострочного сообщения.
 *
 * Отправка меняет сразу две вещи: в ленту встаёт сообщение, а поле ввода
 * схлопывается, и нижний отступ едет за ним. Смотреть: последнее сообщение
 * обязано оказаться целиком над панелью, как бы ни совпали эти движения.
 */
export const SendCollapseDemo: FC<ISendCollapseDemoProps> = ({ onBack }) => {
  const listRef = useRef<IAnchorListRef>(null);
  const { rows, dayIndices, send, loadOlder, toggleReaction } = useLiveChat();
  const [text, setText] = useState("");
  const [isSmooth, setSmooth] = useState(true);
  const isAtEnd = useSharedValue(true);
  const composerHeight = useSharedValue(COMPOSER_HEIGHT);
  const keyboard = useKeyboardInset({ barHeight: composerHeight });

  const sharedValues = useMemo(
    () => ({ isWithinMaintainScrollAtEndThreshold: isAtEnd }),
    [isAtEnd],
  );
  const sticky = useMemo<IAnchorListStickyConfig<LiveChatRowData>[]>(
    () => [{ edge: "start", indices: dayIndices }],
    [dayIndices],
  );
  const renderItem = useCallback(
    ({ item }: IAnchorListRenderItemProps<LiveChatRowData>) => (
      <LiveChatRow
        row={item}
        onPress={toggleReaction}
        onReplyPress={toggleReaction}
      />
    ),
    [toggleReaction],
  );

  const handleSend = useCallback(() => {
    const trimmed = text.trim();

    if (!trimmed) return;
    send(trimmed);
    setText("");
  }, [send, text]);
  const handleFill = useCallback(() => setText(LINES.join("\n")), []);
  const handleFillShort = useCallback(() => setText(LINES[0]!), []);
  const handleJump = useCallback(
    () => listRef.current?.scrollToEnd({ animated: true }),
    [],
  );

  return (
    <Screen title={"Отправка многострочного"} onBack={onBack}>
      <View style={ss.controls}>
        <ChipRow>
          <ActionChip title={"Набрать 5 строк"} onPress={handleFill} />
          <ActionChip title={"Набрать 1 строку"} onPress={handleFillShort} />
        </ChipRow>
        <ToggleRow
          title={"Отступ едет плавно"}
          value={isSmooth}
          onChange={setSmooth}
        />
      </View>

      <View style={ss.body}>
        <AnchorList
          ref={listRef}
          data={rows}
          renderItem={renderItem}
          keyExtractor={liveRowKey}
          getItemType={liveRowType}
          getItemGap={liveRowGap}
          estimatedItemSize={LIVE_ESTIMATED_SIZE}
          alignItemsAtEnd
          initialScroll={INITIAL_SCROLL}
          maintainScrollAtEnd={STICK_TO_END}
          maintainVisibleContentPosition={HOLD_POSITION}
          onStartReached={loadOlder}
          sticky={sticky}
          insetEnd={keyboard.contentInset}
          sharedValues={sharedValues}
          recycleItems
          style={ss.list}
        />
        <JumpToEndButton
          bottomInset={keyboard.liveInset}
          isAtEnd={isAtEnd}
          onPress={handleJump}
        />
        <MultilineComposer
          keyboard={keyboard}
          height={composerHeight}
          text={text}
          onChangeText={setText}
          onSend={handleSend}
          isSmooth={isSmooth}
        />
      </View>
    </Screen>
  );
};

SendCollapseDemo.displayName = "SendCollapseDemo";

const ss = StyleSheet.create({
  body: { flex: 1 },
  controls: { gap: 6, paddingBottom: 6, paddingHorizontal: 12 },
  list: { flex: 1 },
});
