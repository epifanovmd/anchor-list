import type {
  IAnchorListRef,
  IAnchorListRenderItemProps,
  IAnchorListStickyConfig,
} from "@epifanovmd/anchor-list";
import {
  AnchorList,
  anchorListPerf,
  useAnchorListState,
  useAnchorListValue,
} from "@epifanovmd/anchor-list";
import type { FC } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";

import type { ILiveChat, LiveChatRowData } from "../live-chat";
import {
  LIVE_AVATAR_SIZE,
  LIVE_ESTIMATED_SIZE,
  LiveAvatar,
  LiveChatRow,
  LiveComposer,
  liveRowGap,
  liveRowKey,
  liveRowType,
  messageKey,
  useLiveChat,
} from "../live-chat";
import { JumpToEndButton } from "../rows";
import { ActionChip, ChipRow, Screen, useKeyboardInset } from "../ui";

const COMPOSER_HEIGHT = 48;
/** Зазор между последним сообщением и панелью ввода. */
const COMPOSER_GAP = 6;
/** Пауза между живыми сообщениями, мс. */
const LIVE_INTERVAL_MS = 1500;
/** За сколько экранов до края просить следующую страницу. */
const PRELOAD_SCREENS = 3;
const HOLD_POSITION = { data: true, size: true };
const STICK_TO_END = { onlyWhenAtEnd: true, animated: true };

/** Чем управляет автоматический прогон стенда. */
export interface ILiveChatControls {
  chat: ILiveChat;
  list: IAnchorListRef;
  openReply: (seq: number) => void;
  jumpToEnd: () => void;
  submit: (text: string) => void;
}

interface ILiveChatDemoProps {
  onBack: () => void;
  /** Список показан; повторно не вызывается. */
  onReady?: (getControls: () => ILiveChatControls) => void;
}

/**
 * Стенд живого чата.
 *
 * Всё сразу, как в мессенджере: сообщения приходят, пока читаешь историю,
 * история грузится в обе стороны, даты прилипают сверху, аватары групп — снизу,
 * переход к ответу открывает далёкий кусок переписки, панель ввода растёт с
 * текстом. Каждая механика по отдельности есть на своём стенде — здесь видно,
 * не мешают ли они друг другу.
 */
export const LiveChatDemo: FC<ILiveChatDemoProps> = ({ onBack, onReady }) => {
  const listRef = useRef<IAnchorListRef>(null);
  const chat = useLiveChat();
  const {
    rows,
    dayIndices,
    avatarIndices,
    groupStarts,
    isLatest,
    unreadCount,
    receive,
    send,
    markRead,
    toggleReaction,
    openAround,
    openLatest,
    isLoaded,
  } = chat;
  const [isLive, setLive] = useState(false);

  const listState = useAnchorListState();
  const isNearEnd =
    useAnchorListValue(listState, "isWithinMaintainScrollAtEndThreshold") ??
    true;
  const isAtEnd = useSharedValue(true);
  const composerHeight = useSharedValue(COMPOSER_HEIGHT);
  const keyboard = useKeyboardInset({
    barHeight: composerHeight,
    extraPadding: COMPOSER_GAP,
  });

  useEffect(() => {
    if (!isLive) return;

    const timer = setInterval(receive, LIVE_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isLive, receive]);

  // Прочитано то, до чего доехали: конец ленты на экране.
  useEffect(() => {
    if (isNearEnd && isLatest && unreadCount > 0) markRead();
  }, [isNearEnd, isLatest, unreadCount, markRead]);

  /** Куда перейти, когда загрузится другой кусок переписки. */
  const jump = useRef<number | "end" | undefined>(undefined);

  // До отрисовки, а не после: список обязан узнать о переходе вместе с новым
  // куском, иначе на кадр покажет его строки на прежнем смещении.
  useLayoutEffect(() => {
    const target = jump.current;

    if (target === undefined) return;

    jump.current = undefined;
    if (target === "end") listRef.current?.scrollToEnd();
    else {
      listRef.current?.scrollToKey({
        highlight: true,
        key: messageKey(target),
        viewPosition: 0.5,
      });
    }
  }, [rows]);

  const handleReplyPress = useCallback(
    (seq: number) => {
      if (isLoaded(seq)) {
        listRef.current?.scrollToKey({
          animated: true,
          highlight: true,
          key: messageKey(seq),
          viewPosition: 0.5,
        });

        return;
      }

      jump.current = seq;
      openAround(seq);
    },
    [isLoaded, openAround],
  );

  const handleJumpToEnd = useCallback(() => {
    if (isLatest) {
      listRef.current?.scrollToEnd({ animated: true });

      return;
    }

    jump.current = "end";
    openLatest();
  }, [isLatest, openLatest]);

  // Своё сообщение показывается всегда, где бы ни стояла лента.
  const handleSend = useCallback(
    (text: string) => {
      send(text);
      if (!isLatest) {
        openLatest();
        jump.current = "end";
      } else if (!isNearEnd) jump.current = "end";
    },
    [send, isLatest, isNearEnd, openLatest],
  );

  const sticky = useMemo<IAnchorListStickyConfig<LiveChatRowData>[]>(
    () => [
      { edge: "start", indices: dayIndices },
      {
        edge: "end",
        groupStarts,
        indices: avatarIndices,
        mode: "offset",
        renderOverlay: row => <LiveAvatar row={row} />,
        size: LIVE_AVATAR_SIZE,
      },
    ],
    [dayIndices, avatarIndices, groupStarts],
  );

  const renderItem = useCallback(
    ({
      item,
      stickyOffset,
      stickyPinned,
    }: IAnchorListRenderItemProps<LiveChatRowData>) => {
      anchorListPerf.count("renderItem");

      return (
        <LiveChatRow
          row={item}
          stickyOffset={stickyOffset}
          stickyPinned={stickyPinned}
          onPress={toggleReaction}
          onReplyPress={handleReplyPress}
        />
      );
    },
    [toggleReaction, handleReplyPress],
  );

  const controls = useRef<Omit<ILiveChatControls, "list">>(undefined);

  useEffect(() => {
    controls.current = {
      chat,
      jumpToEnd: handleJumpToEnd,
      openReply: handleReplyPress,
      submit: handleSend,
    };
  }, [chat, handleJumpToEnd, handleReplyPress, handleSend]);

  const handleLoad = useCallback(
    () => onReady?.(() => ({ ...controls.current!, list: listRef.current! })),
    [onReady],
  );

  const sharedValues = useMemo(
    () => ({ isWithinMaintainScrollAtEndThreshold: isAtEnd }),
    [isAtEnd],
  );

  const receiveOne = useCallback(() => receive(1), [receive]);
  const receiveMany = useCallback(() => receive(10), [receive]);
  const toggleLive = useCallback(() => setLive(value => !value), []);

  return (
    <Screen title={"Живой чат"} onBack={onBack}>
      <View style={ss.chips}>
        <ChipRow>
          <ActionChip
            title={isLive ? "■ Остановить" : "▶ Живые"}
            onPress={toggleLive}
          />
          <ActionChip title={"+1"} onPress={receiveOne} />
          <ActionChip title={"+10"} onPress={receiveMany} />
        </ChipRow>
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
          maintainScrollAtEnd={isLatest ? STICK_TO_END : undefined}
          maintainVisibleContentPosition={HOLD_POSITION}
          onStartReached={chat.loadOlder}
          onStartReachedThreshold={PRELOAD_SCREENS}
          onEndReached={chat.loadNewer}
          onEndReachedThreshold={PRELOAD_SCREENS}
          onLoad={handleLoad}
          sticky={sticky}
          insetEnd={keyboard.contentInset}
          sharedValues={sharedValues}
          state={listState}
          recycleItems
          style={ss.list}
        />

        <JumpToEndButton
          bottomInset={keyboard.liveInset}
          isAtEnd={isAtEnd}
          count={unreadCount}
          onPress={handleJumpToEnd}
        />
        <LiveComposer
          keyboard={keyboard}
          height={composerHeight}
          onSend={handleSend}
        />
      </View>
    </Screen>
  );
};

LiveChatDemo.displayName = "LiveChatDemo";

const INITIAL_SCROLL = { type: "end" } as const;

const ss = StyleSheet.create({
  body: { flex: 1 },
  chips: { paddingBottom: 6, paddingHorizontal: 12 },
  list: { flex: 1 },
});
