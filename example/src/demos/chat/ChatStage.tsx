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
import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";

import { JumpToEndButton } from "../../rows";
import { toListProps } from "../../settings";
import { useKeyboardInset } from "../../ui";
import type { ChatFeedRowData } from "./chat-feed";
import {
  chatRowGap,
  chatRowKey,
  chatRowType,
  ESTIMATED_ROW_SIZE,
} from "./chat-feed";
import type { IChatMessage } from "./chat-message";
import { createWords, isCollapsible } from "./chat-message";
import type { IChatSettings } from "./chat-settings";
import { getInitialScroll } from "./chat-settings";
import { ChatComposer } from "./ChatComposer";
import { ChatEmpty } from "./ChatEmpty";
import { ChatFeedRow } from "./ChatFeedRow";
import { ChatToolbar } from "./ChatToolbar";
import type { MessageAction } from "./MessageMenu";
import { MessageMenu } from "./MessageMenu";
import { useBotAnswer } from "./useBotAnswer";
import { useChatFeed } from "./useChatFeed";
import { useChatNavigation } from "./useChatNavigation";
import { useChatSticky } from "./useChatSticky";
import { useComposer } from "./useComposer";
import { useIncoming } from "./useIncoming";
import { useSending } from "./useSending";

/** Свёрнутая панель: одна строка поля и её отступы. */
const COMPOSER_HEIGHT = 57;
const DRAFT = ["Первая строка", "вторая", "третья", "четвёртая", "пятая"].join(
  "\n",
);
/** На столько сообщений назад уводит «К давнему»: заведомо не загружено. */
const FAR_DISTANCE = 5000;

interface IChatStageProps {
  settings: IChatSettings;
}

/** Лента чата, поле ввода и всё, что над ними происходит. */
export const ChatStage: FC<IChatStageProps> = ({ settings }) => {
  const {
    historyLength,
    stickToEnd,
    isStickAnimated,
    holdData,
    holdSize,
    resizeMs,
  } = settings;
  const listRef = useRef<IAnchorListRef>(null);
  const feed = useChatFeed(settings);
  const { rows, isLatest, append, update, remove, restore } = feed;

  const listState = useAnchorListState();
  const isNearEnd =
    useAnchorListValue(listState, "isWithinMaintainScrollAtEndThreshold") ??
    true;
  const isAtEnd = useSharedValue(true);
  const sharedValues = useMemo(
    () => ({ isWithinMaintainScrollAtEndThreshold: isAtEnd }),
    [isAtEnd],
  );
  const composerHeight = useSharedValue(COMPOSER_HEIGHT);
  const keyboard = useKeyboardInset({
    barHeight: composerHeight,
    enabled: settings.hasKeyboardInset,
  });

  const incoming = useIncoming({
    append,
    intervalMs: settings.liveIntervalMs,
    isAtLatest: isNearEnd && isLatest,
  });
  const bot = useBotAnswer(feed, settings.answerWords);
  const { openMessage, openEnd, revealEnd } = useChatNavigation(
    listRef,
    feed,
    settings,
  );

  // Своё сообщение показывается всегда, где бы ни стояла лента. У конца его
  // показывает прилипание.
  const handleSent = useCallback(() => {
    if (!isLatest || !isNearEnd) revealEnd();
  }, [isLatest, isNearEnd, revealEnd]);
  const composer = useComposer(useSending(feed, handleSent));
  const { setText, reply, edit } = composer;

  const [selected, setSelected] = useState<IChatMessage | undefined>(undefined);
  const closeMenu = useCallback(() => setSelected(undefined), []);
  const handlePress = useCallback(
    (message: IChatMessage) => {
      if (isCollapsible(message)) {
        update(message.seq, { isExpanded: !message.isExpanded });
      } else setSelected(message);
    },
    [update],
  );
  const handleAction = useCallback(
    (action: MessageAction, message: IChatMessage) => {
      const { seq } = message;
      const actions: Record<MessageAction, () => void> = {
        reply: () => reply(message),
        edit: () => edit(message),
        react: () =>
          update(seq, { reactions: message.reactions ? undefined : ["👍"] }),
        extend: () =>
          update(seq, {
            isEdited: true,
            text: `${message.text} ${createWords(seq, 14).join(" ")}`,
          }),
        remove: () => remove(seq),
      };

      closeMenu();
      actions[action]();
    },
    [closeMenu, edit, remove, reply, update],
  );
  const handleFill = useCallback(() => setText(DRAFT), [setText]);
  const handleOpenFar = useCallback(
    () => openMessage(Math.max(0, historyLength - FAR_DISTANCE)),
    [openMessage, historyLength],
  );

  const sticky = useChatSticky(feed, settings);
  const holdPosition = useMemo(
    () => ({ data: holdData, size: holdSize }),
    [holdData, holdSize],
  );
  // Пока загружен не конец переписки, прилипать не к чему: конец куска — не
  // последнее сообщение.
  const stick = useMemo(
    () =>
      stickToEnd && isLatest
        ? { onlyWhenAtEnd: true, animated: isStickAnimated }
        : undefined,
    [stickToEnd, isLatest, isStickAnimated],
  );
  const resize = useMemo(
    () => (resizeMs > 0 ? { duration: resizeMs } : false),
    [resizeMs],
  );
  const renderItem = useCallback(
    ({
      item,
      stickyOffset,
      stickyPinned,
    }: IAnchorListRenderItemProps<ChatFeedRowData>) => (
      <ChatFeedRow
        row={item}
        stickyOffset={stickyOffset}
        stickyPinned={stickyPinned}
        onPress={handlePress}
        onLongPress={setSelected}
        onReplyPress={openMessage}
      />
    ),
    [handlePress, openMessage],
  );

  return (
    <>
      <ChatToolbar
        incoming={incoming}
        bot={bot}
        removedCount={feed.removedCount}
        onRestore={restore}
        onFill={handleFill}
        onOpenFar={handleOpenFar}
      />
      <View style={ss.body}>
        <AnchorList
          {...toListProps(settings)}
          ref={listRef}
          data={rows}
          renderItem={renderItem}
          keyExtractor={chatRowKey}
          getItemType={chatRowType}
          getItemGap={chatRowGap}
          estimatedItemSize={ESTIMATED_ROW_SIZE}
          alignItemsAtEnd={settings.alignItemsAtEnd}
          animateItemResize={resize}
          initialScroll={getInitialScroll(settings)}
          maintainScrollAtEnd={stick}
          maintainScrollAtEndThreshold={settings.stickThreshold}
          maintainVisibleContentPosition={holdPosition}
          onStartReached={feed.loadOlder}
          onStartReachedThreshold={settings.preloadScreens}
          onEndReached={feed.loadNewer}
          onEndReachedThreshold={settings.preloadScreens}
          keyboardShouldPersistTaps={"handled"}
          ListEmptyComponent={ChatEmpty}
          sticky={sticky}
          insetEnd={keyboard.contentInset}
          sharedValues={sharedValues}
          state={listState}
          style={ss.list}
        />
        <JumpToEndButton
          bottomInset={keyboard.liveInset}
          isAtEnd={isAtEnd}
          count={incoming.unreadCount}
          onPress={openEnd}
        />
        <ChatComposer
          keyboard={keyboard}
          height={composerHeight}
          composer={composer}
          isSmooth={settings.isInsetSmooth}
        />
        {selected ? (
          <MessageMenu
            message={selected}
            onSelect={handleAction}
            onClose={closeMenu}
          />
        ) : null}
      </View>
    </>
  );
};

ChatStage.displayName = "ChatStage";

const ss = StyleSheet.create({
  body: { flex: 1 },
  list: { flex: 1 },
});
