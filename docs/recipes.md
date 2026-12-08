# Рецепты

Законченные конфигурации под типовые задачи.

## Оглавление

- [Экран переписки](#экран-переписки)
- [Бесконечная лента](#бесконечная-лента)
- [Восстановление позиции](#восстановление-позиции)
- [Прилипающие заголовки дат](#прилипающие-заголовки-дат)
- [Кнопка «вниз»](#кнопка-вниз)
- [Переход к цитате](#переход-к-цитате)
- [Индикатор прокрутки](#индикатор-прокрутки)
- [Живое число без рендеров](#живое-число-без-рендеров)
- [Отметка о прочтении](#отметка-о-прочтении)

---

## Экран переписки

История вверх, новые сообщения вниз, панель ввода, прилипающие даты.

```tsx
export const ChatScreen = ({ chatId }: { chatId: string }) => {
  const listRef = useRef<IAnchorListRef>(null);
  const { rows, dayIndices, loadOlder, send } = useChat(chatId);

  const isAtEnd = useSharedValue(true);

  // Одно перекрытие на всех: контент, скролл, индикатор, прилипание и кнопка.
  const composerHeight = useSharedValue(COMPOSER_HEIGHT);
  const keyboard = useKeyboardInset({ barHeight: composerHeight });

  const sticky = useMemo<IAnchorListStickyConfig<ChatRow>[]>(
    () => [{ edge: "start", indices: dayIndices }],
    [dayIndices],
  );

  const sharedValues = useMemo(
    () => ({ isWithinMaintainScrollAtEndThreshold: isAtEnd }),
    [isAtEnd],
  );

  const maintainVisibleContentPosition = useMemo(
    () => ({ data: true, size: true }),
    [],
  );

  const maintainScrollAtEnd = useMemo(
    () => ({ onlyWhenAtEnd: true, animated: true }),
    [],
  );

  const renderItem = useCallback(
    ({ item }: IAnchorListRenderItemProps<ChatRow>) => <ChatRowView row={item} />,
    [],
  );

  return (
    <View style={{ flex: 1 }}>
      <AnchorList
        ref={listRef}
        data={rows}
        renderItem={renderItem}
        keyExtractor={row => row.key}
        getItemType={row => row.type}
        getFixedItemSize={row => (row.type === "day" ? 44 : undefined)}
        estimatedItemSize={92}
        // Открыться внизу, у последнего сообщения.
        initialScroll={{ type: "end" }}
        // Пока сообщений меньше экрана — прижать к низу.
        alignItemsAtEnd
        // Новое сообщение приезжает само, если пользователь и так стоял внизу.
        maintainScrollAtEnd={maintainScrollAtEnd}
        // История, приезжающая сверху, не двигает то, что на экране.
        maintainVisibleContentPosition={maintainVisibleContentPosition}
        onStartReached={loadOlder}
        onStartReachedThreshold={0.4}
        sticky={sticky}
        // Распорка под панель, выравнивание, подъём смещения, отступ
        // индикатора и отступ якоря конечной кромки — всё отсюда.
        insetEnd={keyboard.contentInset}
        sharedValues={sharedValues}
        recycleItems
        style={{ flex: 1 }}
      />

      <JumpToEndButton
        bottomInset={keyboard.contentInset}
        isAtEnd={isAtEnd}
        onPress={() => listRef.current?.scrollToEnd({ animated: true })}
      />

      <Composer onSend={send} keyboard={keyboard} />
    </View>
  );
};
```

Хуки клавиатуры — в примере:
[`useKeyboardHeight`](../example/src/ui/useKeyboardHeight.ts) — сырая высота
покадрово, [`useKeyboardInset`](../example/src/ui/useKeyboardInset.ts) —
перекрытие, которое и уходит в `insetEnd`.

Разбор частей: [удержание позиции](maintain-position.md),
[подгрузка](pagination.md), [отступы](insets.md), [прилипание](sticky.md).

---

## Бесконечная лента

Растёт только вниз, компенсация не нужна.

```tsx
export const Feed = () => {
  const { posts, loadMore, loading, hasMore } = useFeed();

  const handleEndReached = useCallback(() => {
    if (loading || !hasMore) return;

    loadMore();
  }, [loading, hasMore, loadMore]);

  const renderItem = useCallback(
    ({ item }: { item: IPost }) => <PostCard post={item} />,
    [],
  );

  return (
    <AnchorList
      data={posts}
      renderItem={renderItem}
      keyExtractor={post => post.id}
      getItemType={post => post.layout}
      estimatedItemSize={220}
      onEndReached={handleEndReached}
      onEndReachedThreshold={0.5}
      ListFooterComponent={loading ? <FeedSpinner /> : null}
      recycleItems
      style={{ flex: 1 }}
    />
  );
};
```

---

## Восстановление позиции

Список открывается там, где его оставили, без видимого прыжка.

```tsx
const SCREEN_ID = "chat:42";

export const RestorableList = ({ data }: { data: ChatRow[] }) => {
  const listRef = useRef<IAnchorListRef>(null);

  // Чтение синхронное и ровно одно: позиция нужна к первому кадру.
  const [saved] = useState(() => storage.read(SCREEN_ID));

  // Снимок как есть: строка по ключу, а не по индексу — между сохранением и
  // открытием данные могли пополниться сверху; снятый у конца — конец. Если
  // строки уже нет, список сам откроется как обычно.
  const initialScroll = useMemo<AnchorListInitialScroll | undefined>(
    () => saved && { type: "anchor", anchor: saved },
    [saved],
  );

  const savePosition = useCallback(() => {
    // Снимок со знаком: отрицательное смещение значит, что строка уходит за
    // кромку, — именно оно вернёт её ровно тем же куском.
    const anchor = listRef.current?.getScrollAnchor();

    if (anchor) storage.write(SCREEN_ID, anchor);
  }, []);

  // Снимок при уходе с экрана. Видимость сообщает только о смене состава строк,
  // поэтому доводка скролла внутри той же строки в неё не попала бы.
  useFocusEffect(useCallback(() => savePosition, [savePosition]));

  return (
    <AnchorList
      ref={listRef}
      data={data}
      initialScroll={initialScroll}
      // Размеры строк переживают экран: открытие без единого замера.
      sizeCache={sizeCache}
      // ...
    />
  );
};

// Вне компонента: кэш живёт, пока живёт модуль.
const sizeCache = createAnchorListSizeCache();
```

**Хранилище должно быть синхронным** — MMKV, а не AsyncStorage.

---

## Прилипающие заголовки дат

Индексы считает тот, кто строит данные:

```tsx
const buildRows = (messages: IMessage[]) => {
  const rows: ChatRow[] = [];
  const dayIndices: number[] = [];

  let previousDay: string | undefined;

  for (const message of messages) {
    if (message.day !== previousDay) {
      previousDay = message.day;
      dayIndices.push(rows.length);
      rows.push({ type: "day", key: `d-${message.day}`, day: message.day });
    }

    rows.push(message);
  }

  return { rows, dayIndices };
};
```

```tsx
const { rows, dayIndices } = useMemo(() => buildRows(messages), [messages]);

// Спиннер сверху сдвигает всё под собой — индексы нужно поправить.
const stickyIndices = useMemo(
  () => (loadingOlder ? dayIndices.map(index => index + 1) : dayIndices),
  [dayIndices, loadingOlder],
);

const sticky = useMemo<IAnchorListStickyConfig<ChatRow>[]>(
  () => [{ edge: "start", indices: stickyIndices, offset: navbarHeight }],
  [stickyIndices, navbarHeight],
);
```

Прилипание аватаров групп к нижней кромке (режим `offset`) разобрано отдельно —
[Прилипание](sticky.md#режим-offset).

---

## Кнопка «вниз»

Полностью на UI-потоке: ни одного рендера при скролле.

```tsx
const isAtEnd = useSharedValue(true);

const sharedValues = useMemo(
  () => ({ isWithinMaintainScrollAtEndThreshold: isAtEnd }),
  [isAtEnd],
);

const style = useAnimatedStyle(() => ({
  opacity: withTiming(isAtEnd.value ? 0 : 1, { duration: 250 }),
  transform: [{ translateY: -(bottomInset.value + 12) }],
  // Видимость считается на UI-потоке, поэтому pointerEvents — стилем, а не
  // пропом: React не должен перехватывать тапы скрытой кнопки.
  pointerEvents: isAtEnd.value ? "none" : "auto",
}));

<AnchorList sharedValues={sharedValues} ... />;

<Animated.View style={[styles.fab, style]}>
  <Pressable onPress={() => listRef.current?.scrollToEnd({ animated: true })}>
    <ChevronDown />
  </Pressable>
</Animated.View>;
```

Порог «у конца» настраивается `maintainScrollAtEndThreshold` — тем же, по
которому работает автоприлипание.

---

## Переход к цитате

```tsx
const [quotedKey, setQuotedKey] = useState<string | undefined>(undefined);

const quotedIndex = useMemo(
  () => (quotedKey ? rows.findIndex(row => row.key === quotedKey) : -1),
  [rows, quotedKey],
);

// Распорка даёт цитате у самого конца переписки подняться к верхней кромке.
const anchoredEndSpace = useMemo<IAnchorListAnchoredEndSpace | undefined>(
  () => (quotedIndex === -1 ? undefined : { anchorIndex: quotedIndex, anchorOffset: 12 }),
  [quotedIndex],
);

const jumpTo = useCallback(async (key: string) => {
  setQuotedKey(key);

  // Ключ переживает вставки и удаления, индекс — нет. Подсветка загорится,
  // когда цитата доедет до кадра, — как её рисовать, решает строка.
  const found = listRef.current?.scrollToKey({
    key,
    viewPosition: 0,
    viewOffset: 12,
    animated: true,
    highlight: true,
  });

  // Сообщения нет в загруженном окне — сначала подтянуть контекст вокруг него.
  if (!found) await loadContextAround(key);
}, []);

<AnchorList ref={listRef} anchoredEndSpace={anchoredEndSpace} ... />;

// Строка: подсветка фоном, на UI-потоке.
const MessageRow = ({ row }: { row: ChatRow }) => {
  const { progress } = useAnchorListItemHighlight();
  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [BASE, ACCENT]),
  }));

  return <Animated.View style={style}>…</Animated.View>;
};
```

---

## Индикатор прокрутки

Полоса прогресса, двигающаяся на каждом кадре без единого рендера:

```tsx
const scrollOffset = useSharedValue(0);
const maxScroll = useSharedValue(0);

const sharedValues = useMemo(
  () => ({ scrollOffset, maxScroll }),
  [scrollOffset, maxScroll],
);

const progressStyle = useAnimatedStyle(() => ({
  width: `${
    maxScroll.value > 0
      ? Math.min(100, Math.max(0, (scrollOffset.value / maxScroll.value) * 100))
      : 0
  }%`,
}));

<AnchorList sharedValues={sharedValues} ... />;

<View style={styles.track}>
  <Animated.View style={[styles.bar, progressStyle]} />
</View>;
```

---

## Живое число без рендеров

Скорость, смещение или расстояние до кромки на экране, обновляемые каждый кадр.
Текст в смонтированный узел пишется через `animatedProps` нередактируемого
`TextInput`:

```tsx
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

const LiveNumber = ({ value }: { value: SharedValue<number> }) => {
  const animatedProps = useAnimatedProps(() => {
    const text = value.value.toFixed(2);

    // `defaultValue` — для первого кадра: он ставится до того, как маппер
    // впервые запишет `text`.
    return { text, defaultValue: text } as Partial<TextInputProps>;
  });

  return (
    <AnimatedTextInput
      editable={false}
      value={undefined}
      animatedProps={animatedProps}
      style={{ fontVariant: ["tabular-nums"] }}
    />
  );
};
```

```tsx
const velocity = useSharedValue(0);

<AnchorList sharedValues={useMemo(() => ({ velocity }), [velocity])} />;
<LiveNumber value={velocity} />;
```

`fontVariant: ["tabular-nums"]` держит одинаковую ширину цифр, чтобы текст не
дрожал. Готовый компонент —
[`example/src/ui/LiveNumber.tsx`](../example/src/ui/LiveNumber.tsx).

---

## Отметка о прочтении

```tsx
const handleViewableItemsChanged = useCallback(
  ({ changed }: IAnchorListViewabilityCallbackInfo<ChatRow>) => {
    const read = changed
      .filter(token => token.isViewable && token.item.type === "message")
      .map(token => token.item.id);

    if (read.length > 0) api.markRead(read);
  },
  [],
);

const viewabilityPairs = useMemo<IAnchorListViewabilityPair<ChatRow>[]>(
  () => [
    {
      // Полсекунды и половина строки: мелькнувшее при броске не считается.
      config: { itemVisiblePercentThreshold: 50, minimumViewTime: 500 },
      onViewableItemsChanged: handleViewableItemsChanged,
    },
  ],
  [handleViewableItemsChanged],
);

<AnchorList viewabilityPairs={viewabilityPairs} ... />;
```

---

## Дальше

- [`example/`](../example) — стенды на устройстве, по одному на механику
- [Симптомы](troubleshooting.md) — если что-то из этого повело себя не так
