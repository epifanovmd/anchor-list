# Справочник пропов

Все пропы `AnchorList`. Тип — `IAnchorListProps<TItem>`, где `TItem` выводится из
`data`.

Обязательны только четыре: данные, отрисовка строки, ключ и стартовая оценка
размера. Всё остальное включает отдельные механики.

## Оглавление

- [Данные и отрисовка](#данные-и-отрисовка)
- [Размеры и переработка](#размеры-и-переработка)
- [Слоты](#слоты)
- [Раскладка и позиция](#раскладка-и-позиция)
- [Прилипание](#прилипание)
- [Пороги кромок](#пороги-кромок)
- [Состояние наружу](#состояние-наружу)
- [События](#события)
- [Стили и refs](#стили-и-refs)
- [Пропы ScrollView](#пропы-scrollview)
- [Таблица значений по умолчанию](#таблица-значений-по-умолчанию)

---

## Данные и отрисовка

### `data: readonly TItem[]`

**Обязательный.** Массив элементов. Список не копирует и не мутирует его.

Сравнивается по ссылке: новый массив запускает разбор данных — пересчёт ключей,
типов и объявленных размеров. Мутация существующего массива на месте
(`data.push(...)`) списком не замечается.

### `renderItem: (props: IAnchorListRenderItemProps<TItem>) => ReactNode`

**Обязательный.** Отрисовка одной строки.

```ts
interface IAnchorListRenderItemProps<TItem> {
  item: TItem;
  index: number;
  itemKey: string;
  type: string;
  extraData: unknown;
  stickyOffset?: SharedValue<number>;
  stickyPinned?: SharedValue<boolean>;
}
```

| Поле | Что это |
| --- | --- |
| `item` | Сам элемент |
| `index` | Индекс в **текущих** данных: после подгрузки сверху он у элемента другой |
| `itemKey` | Ключ из `keyExtractor`. Им адресуют состояние строки во внешнем сторе — в отличие от `index`, он у элемента не меняется |
| `type` | Значение, вернувшееся из `getItemType`; пустая строка, если проп не задан |
| `extraData` | Значение пропа `extraData` |
| `stickyOffset` | Смещение прилипания для якорей в режиме `offset`; у остальных строк — `0`. Живёт на UI-потоке, применять через `useAnimatedStyle` |
| `stickyPinned` | Прилипшую копию рисует слой поверх списка: узел, к которому применяется `stickyOffset`, нужно спрятать, оставив на месте для касаний |

Функцию нужно мемоизировать: она уходит в каждый смонтированный контейнер.

Подробности — [Отрисовка строк](rendering.md), последние два поля —
[Прилипание](sticky.md#режим-offset).

### `keyExtractor: (item: TItem, index: number) => string`

**Обязательный.** Постоянный ключ элемента. От индекса зависеть не должен.

По ключу список узнаёт элемент после подгрузки и вставки; на нём держатся
измеренные размеры, переработка контейнеров и удержание видимой позиции.
Дубликаты не допускаются.

### `extraData?: unknown`

Значение, доходящее до каждой ячейки полем `extraData` в `renderItem`: им
перерисовывают строки извне, не трогая `data`.

---

## Размеры и переработка

### `estimatedItemSize: number`

**Обязательный.** Стартовая оценка высоты строки до первого измерения.

Влияет на качество первых кадров. После первых замеров неизмеренные строки
оцениваются по среднему для их типа, а не по этому числу.

### `gap?: number`

Зазор между строками, px. По умолчанию `0`.

```tsx
<AnchorList gap={8} />
```

Лежит **между** слотами, а не внутри них — как `gap` во flexbox: перед первой
строкой и после последней его нет. Шапка и подвал — такие же соседи строк,
поэтому по умолчанию тот же зазор ложится между ними и строками — см.
[`headerGap`](#headergap-number). Строка для списка — ровно то, что вернул
`renderItem`: размер, видимость, границы прилипания, подсветка считаются по
ней, а не по ней плюс отступ. Зазор в `margin` корня строки так не работает —
измеряется узел, а не его внешние отступы. Подробности —
[Отступы и зазоры](rendering.md#отступы-и-зазоры).

### `getItemGap?: (item: TItem, index: number) => number`

Зазор перед конкретной строкой, px; перекрывает `gap`.

```tsx
// Между сообщениями одного автора — 4, между группами — 12.
<AnchorList getItemGap={(row, index) => (row.continuesGroup ? 4 : 12)} />
```

Зазор — свойство пары соседей, поэтому считается заново при каждой смене
данных: подгрузка сверху меняет его у бывшей первой строки, и удержание
позиции отрабатывает это как обычную смену раскладки. У первой строки не
применяется.

### `headerGap?: number`

Зазор между шапкой и первой строкой, px. По умолчанию — `gap`.

### `footerGap?: number`

Зазор между последней строкой и подвалом, px. По умолчанию — `gap`.

```tsx
// Между строками 8, под шапкой 16, перед подвалом — ничего.
<AnchorList gap={8} headerGap={16} footerGap={0} />
```

Оба кладутся только между соседями, которые есть: нужны и строки, и сам слот.
У пустого списка зазоров нет — заглушка встаёт вплотную к шапке. Слот,
переданный как `null`, отсутствует; компонент, вернувший `null`, — нет: о том,
что он ничего не нарисовал, список не знает. Зазор входит в замер слота:
`headerSize` и `footerSize` отдаются вместе с ним.

### `sizeCache?: AnchorListSizeCache`

Кэш измеренных размеров, переживающий размонтирование списка.

```tsx
// Вне компонента: один на экран или на данные.
const sizeCache = createAnchorListSizeCache();

<AnchorList sizeCache={sizeCache} ... />;
```

Строки, измеренные прошлым списком над теми же ключами, известны новому с
первого кадра: он показывается сразу, а стартовая позиция не доводится по
оценкам. Один кэш можно отдать нескольким спискам — они видят замеры друг
друга. Задаётся при монтировании; смена кэша у живого списка не применяется.

Что в кэше: только измеренное, по ключу. Объявленные `getFixedItemSize`
размеры туда не попадают. Устаревший размер заменяет первый свежий замер; если
размеры разом стали другими — сменилась ширина экрана или масштаб шрифта, —
кэш стоит очистить: `sizeCache.clear()`.

Подробности — [Отрисовка](rendering.md#кэш-измерений).

### `getItemType?: (item: TItem, index: number) => string`

Тип контейнера для переиспользования. Контейнер того же типа уже держит нужное
поддерево, поэтому React меняет пропы вместо перемонтирования.

Работает вместе с `recycleItems`. Строки заметно разной формы должны получать
разные типы.

```tsx
getItemType={row => (row.type === "message" && row.hasImage ? "media" : row.type)}
```

Тип также задаёт отдельный счётчик среднего размера: строки одного типа
оцениваются по своим замерам, а не по общим.

### `getFixedItemSize?: (item, index, type) => number | undefined`

Известный размер элемента — измерение для него пропускается.

Возврат `undefined` означает «размер неизвестен, измеряй». Это позволяет задать
точные размеры части строк (разделители, спиннеры) и оставить измерение остальным.

```tsx
getFixedItemSize={row => {
  if (row.type === "day") return 44;
  if (row.type === "spinner") return 56;

  return undefined; // сообщения измеряются
}}
```

Объявленный размер живёт в метриках и обратно в оценочный не превращается: если
нужно перевести список с объявленных размеров на измеряемые, его придётся
пересоздать (сменой `key`).

### `recycleItems?: boolean`

По умолчанию `false`. Переиспользовать смонтированные контейнеры вместо
перемонтирования.

С включённой переработкой контейнер переживает смену элемента: меняются его
пропы, поддерево остаётся.

> [!WARNING]
> **`useState` внутри строки при этом достаётся чужому элементу:** он живёт
> вместе с контейнером. Для состояния, живущего пока строка на экране, есть
> [`useAnchorListItemState`](rendering.md#состояние-внутри-ячейки); состояние,
> обязанное пережить уход строки за пределы диапазона, держат во внешнем сторе
> по `itemKey`.

### `itemsAreEqual?: (prev: TItem, next: TItem, index: number) => boolean`

Сравнение элементов для пропуска повторного рендера ячейки. По умолчанию
элементы сравниваются по ссылке: новый объект с теми же полями перерисует строку.

```tsx
itemsAreEqual={(prev, next) => prev.id === next.id && prev.text === next.text}
```

### `drawDistance?: number`

По умолчанию `400`. Запас отрисовки за пределами вьюпорта, px.

Строки этого запаса смонтированы и измерены заранее, к моменту, когда до них
доходит скролл. По ходу движения запас дополнительно растёт со скоростью — этим
список распоряжается сам, и настраивать это нельзя.

См. [Производительность](performance.md#drawdistance).

### `scrollThrottleDistance?: number`

По умолчанию `24`. Через сколько пикселей прокрутки список пересчитывает, какие
строки должны быть на экране.

Величина в **пикселях**, не в миллисекундах: порог по пути, а не по времени.

**Значения в `state` обновляются такими же шагами.** У кромок контента шаг не
применяется при любом значении.

На `sharedValues` это не влияет: смещение, фазы жеста, расстояния до кромок и
флаги считаются на UI-потоке каждым кадром.

---

## Слоты

### `ListHeaderComponent?: ComponentType<unknown> | ReactElement | null`

Шапка списка. Принимается и элементом, и типом компонента.

Высота шапки измеряется и входит в полную высоту контента, но не в `totalSize`
(суммарную высоту элементов). Смещения элементов внутри списка считаются в
координатах элементов, а наружу отдаются в координатах контента — с учётом шапки
и отступа контейнера контента над ней (`contentOrigin`).

### `ListFooterComponent?: ComponentType<unknown> | ReactElement | null`

Подвал списка. Сюда обычно ставят распорку под панель ввода —
см. [Отступы и клавиатура](insets.md).

### `ListEmptyComponent?: ComponentType<unknown> | ReactElement | null`

Показывается вместо элементов, когда `data` пуст. Шапка и подвал при этом
остаются на месте.

Заглушка растягивается на свободное место: пока она показана, контент
растягивается на вьюпорт (`flexGrow: 1`), а обёртка заглушки забирает всё, что
осталось после шапки и подвала. Чтобы поставить её по центру, корню заглушки
достаточно `flex: 1` и `justifyContent: "center"`:

```tsx
<AnchorList
  ListEmptyComponent={
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>Пусто</Text>
    </View>
  }
/>
```

Подвал у пустого списка поэтому стоит у конца вьюпорта. Как только появляются
строки, контент снова высотой с них самих.

### `ItemSeparatorComponent?: ComponentType<unknown> | null`

Рисуется внутри ячейки, под содержимым строки, и **входит в её высоту**.

Это отличается от `FlatList`, где разделитель — отдельный узел между ячейками.
Здесь он часть ячейки, поэтому измеренная высота строки включает разделитель, и
`getFixedItemSize` для такой строки тоже обязан его учитывать.

---

## Раскладка и позиция

### `horizontal?: boolean`

По умолчанию `false`. Элементы идут слева направо, а не сверху вниз.

Механики от оси не зависят: диапазон отрисовки, позиции, компенсация видимой
позиции, пороги кромок, прилипание и видимость считаются вдоль одной оси, и
какой именно — расчёт не знает. Ось меняет только слой отрисовки.

Что меняется на практике:

| | `horizontal={false}` | `horizontal` |
| --- | --- | --- |
| Размер элемента | высота | ширина |
| `estimatedItemSize`, `getFixedItemSize` | высота | ширина |
| Кромка `start` / `end` в [`sticky`](#sticky-ianchorliststickyconfigtitem) | верх / низ | лево / право |
| `stickyOffset` применяется | `translateY` | `translateX` |
| [`insetEnd`](#insetend-sharedvaluenumber) отступает от | низа | правого края |
| Размер списка задаёт | высота (`flex: 1`) | высота ленты, явным числом |

Строка получает высоту вьюпорта и собственную ширину — зеркально вертикальному
списку. Ширину задаёт содержимое или `getFixedItemSize`, а высота приходит от
списка: корень `renderItem` растянут на всю высоту ленты, и `flex: 1` внутри
него работает так же, как ширина в вертикальном списке. Задавать корню свою
высоту не нужно — она отвяжет карточку от кромок ленты.

**RTL не поддерживается.** Под RTL нативный слой отсчитывает смещение от правой
кромки, а нативное удержание позиции этого не учитывает и компенсирует в
обратную сторону. В DEV список один раз предупреждает в консоль — см.
[Ограничения](limitations.md#особенности-поведения).

Стенды: «Горизонтальная ось» и «Прилипание по горизонтали» в `example/`.

### `alignItemsAtEnd?: boolean`

По умолчанию `false`. Прижать контент к концу, когда он короче вьюпорта.

Разницу добирает сдвиг слоя контейнеров вниз: высота контента от него не
меняется, короткий список остаётся непрокручиваемым.

Место под панелью ввода из сдвига вычитается — его отдаёт распорка
[`insetEnd`](#insetend-sharedvaluenumber). Пока контента меньше экрана, этот же
сдвиг поднимает его вместе с клавиатурой.

### `initialScroll?: AnchorListInitialScroll`

Позиция, с которой список открывается.

```ts
type AnchorListInitialScroll =
  | { type: "end" }
  | { type: "offset"; offset: number }
  | {
      type: "index";
      index: number;
      viewPosition?: number;
      viewOffset?: number;
      highlight?: boolean | { duration?: number; fade?: number };
    }
  | {
      type: "key";
      key: string;
      viewPosition?: number;
      viewOffset?: number;
      highlight?: boolean | { duration?: number; fade?: number };
    }
  | {
      type: "anchor";
      anchor: { key: string; offset: number; atEnd: boolean };
      highlight?: boolean | { duration?: number; fade?: number };
    };
```

До применения стартовой позиции список не показан. `highlight` подсвечивает
строку после показа — как у [`scrollToKey`](imperative-api.md#подсветка).

`key` — то же, что `index`, но строка адресуется ключом: ключ переживает
подгрузку истории и перезагрузку данных, индекс — нет. Если ключа в данных нет,
список открывается как без стартовой позиции; пока данные пусты — ждёт их.

`anchor` — снимок [`getScrollAnchor`](imperative-api.md#getscrollanchor) как
есть: та же строка тем же куском, как `key` со смещением снимка, а снимок,
снятый у конца, — как `end`. Объект снимка держите стабильным между рендерами
(из хранилища — в `useState` или `useMemo`): новый объект — новая стартовая
позиция.

Пока стартовый скролл активен, пороги кромок не проверяются.

Подробности — [Скролл и позиционирование](scrolling.md#стартовая-позиция).

### `maintainVisibleContentPosition?: IAnchorListMaintainVisibleContentPosition<TItem>`

Удержание видимой позиции при изменениях выше вьюпорта.

```ts
interface IAnchorListMaintainVisibleContentPosition<TItem> {
  data?: boolean;
  size?: boolean;
  shouldRestorePosition?: (item: TItem, index: number) => boolean;
}
```

| Поле | По умолчанию | Что делает |
| --- | --- | --- |
| `data` | `false` | Компенсировать вставку и удаление элементов |
| `size` | `false` | Компенсировать изменение размеров уже отрисованных элементов. На быстром броске не работает — [почему](maintain-position.md#что-стоит-знать) |
| `shouldRestorePosition` | — | Выбор якоря восстановления; по умолчанию — первый видимый элемент |

Полный разбор — [Удержание позиции](maintain-position.md).

### `maintainScrollAtEnd?: IAnchorListMaintainScrollAtEnd`

Автоприлипание к концу списка при добавлении элементов.

```ts
interface IAnchorListMaintainScrollAtEnd {
  onlyWhenAtEnd?: boolean;
  animated?: boolean;
}
```

| Поле | По умолчанию | Что делает |
| --- | --- | --- |
| `onlyWhenAtEnd` | `false` | Прилипать только если пользователь уже у конца |
| `animated` | `false` | Доводить позицию анимацией, а не мгновенно |

Сам факт наличия объекта включает механику; `undefined` её выключает.

### `maintainScrollAtEndThreshold?: number`

По умолчанию `0.1`. Порог «у конца» в долях длины вьюпорта — для
`maintainScrollAtEnd` и сигнала `isWithinMaintainScrollAtEndThreshold`.

Это **отдельный** порог от порогов подгрузки: «у низа» для кнопки возврата и
«пора подгружать» — разные расстояния.

### `anchoredEndSpace?: IAnchorListAnchoredEndSpace`

Распорка у конца списка, растущая до якоря.

```ts
interface IAnchorListAnchoredEndSpace {
  anchorIndex: number;
  anchorOffset?: number;
  maxSize?: number;
  onSizeChanged?: (size: number) => void;
}
```

| Поле | Что делает |
| --- | --- |
| `anchorIndex` | Элемент, который должен доставать до верхней кромки |
| `anchorOffset` | Дополнительный отступ над якорем |
| `maxSize` | Верхняя граница размера распорки |
| `onSizeChanged` | Текущий размер распорки; меняется вместе с раскладкой |

Резервирует место под последним элементом ровно настолько, чтобы якорный
элемент мог подняться к верхней кромке вьюпорта: так работает переход к
цитируемому сообщению у самого конца переписки.

В отступ конца распорка входит, в расстояние до кромки для порогов подгрузки —
нет.

### `snap?: IAnchorListSnap<TItem>`

Притяжение скролла к строкам. Снап делает нативный `ScrollView` — в инерции, с
физикой платформы; список переводит строки в его `snapToOffsets` и уточняет их
по замерам.

| Поле | По умолчанию | Что делает |
| --- | --- | --- |
| `to` | — | Какие строки — точки: `"item"` (каждая), массив индексов или `(item, index) => boolean` |
| `align` | `"start"` | Где во вьюпорте встаёт строка: `"start"`, `"center"`, `"end"` |
| `offset` | `0` | Сдвиг точки к началу, px: под навбар поверх списка |
| `oneAtATime` | `false` | Не дальше одной точки за бросок — постраничное листание (`disableIntervalMomentum`) |
| `snapToStart` | `true` | Начало контента — тоже точка; `false` — до первой точки скролл свободный |
| `snapToEnd` | `true` | Конец контента — тоже точка; `false` — после последней точки скролл свободный |

Строка встаёт туда же, куда её ставит `scrollToIndex` с соответствующим
`viewPosition`. Точки за пределом скролла сливаются в него.

Точки обновляются, пока список стоит и в начале жеста: нативный слой читает их,
только когда палец отпускает экран, а на броске замеры идут каждый кадр.
Подробнее — [Скролл и позиционирование](scrolling.md#снап).

### `snapToIndices?: number[]`

Сокращение для `snap={{ to: snapToIndices }}`; `snap` его перекрывает.

---

## Прилипание

### `sticky?: IAnchorListStickyConfig<TItem>[]`

Наборы прилипающих элементов. На каждой кромке — не более одного набора.

```ts
interface IAnchorListStickyConfig<TItem = unknown> {
  edge: "start" | "end";
  indices: number[];
  offset?: SharedValue<number>;
  mode?: "container" | "offset";
  size?: number;
  groupStarts?: number[];
  limitInset?: number;
  renderOverlay?: (item: TItem, index: number) => ReactNode;
}
```

| Поле | По умолчанию | Что делает |
| --- | --- | --- |
| `edge` | — | Кромка, у которой останавливаются якоря набора |
| `indices` | — | Индексы якорей, **по возрастанию** |
| `offset` | высота распорки `insetEnd` у конечной кромки, `0` у начальной | Отступ от кромки: навбар сверху, панель ввода, клавиатура и безопасная зона снизу. Shared value, потому что величина динамическая. Снизу подставляется [`insetEnd`](#insetend-sharedvaluenumber), если не задан свой |
| `mode` | `"container"` | `container` — прилипает вся строка; `offset` — строка стоит на месте, смещение приходит в `renderItem` |
| `size` | высота строки | Высота прилипающего объекта в режиме `offset` |
| `groupStarts` | — | Индекс первой строки группы для каждого якоря, параллельно `indices` |
| `limitInset` | `0` | Сдвиг верхней границы группы вниз, px |
| `renderOverlay` | `renderItem` в режиме `container` | Прилипшая копия якоря для слоя поверх списка |

Индексы адресуют строки в **текущих** данных: если сверху появился спиннер, все
индексы сдвинулись на единицу, и их нужно пересчитать.

Полный разбор обоих режимов — [Прилипание](sticky.md).

---

## Пороги кромок

### `onStartReached?: (info: { distanceFromStart: number }) => void`

Скролл подошёл к началу контента — пора подгружать предыдущую страницу.

Вызывается **один раз на вход** в пороговую зону. Повторно — на новом жесте к
этой кромке, а у короткого контента (короче вьюпорта) ещё и когда список
изменился, а кромка всё ещё в зоне: прокрутить такой список нечем, и жеста
может не быть вовсе.

### `onStartReachedThreshold?: number`

По умолчанию `0.5`. Порог начала в долях длины вьюпорта. `0.5` — половина экрана
до кромки.

### `onEndReached?: (info: { distanceFromEnd: number }) => void`

Скролл подошёл к концу контента. Один раз на вход в зону, как у
`onStartReached`, но повтор по изменению — всегда: пришла порция или сменились
данные, а конец всё ещё в зоне — колбэк зовётся снова. Так короткая страница
догружается без жеста, а срабатывание, пропущенное занятым потребителем,
повторяется со следующей сменой данных. Свой флаг «уже гружу» обязателен.

`distanceFromEnd` считается **без** отступа конца (`anchoredEndSpace` и распорка
`alignItemsAtEnd` в него не входят).

### `onEndReachedThreshold?: number`

По умолчанию `0.5`. Порог конца в долях длины вьюпорта.

Подробнее о поведении порогов — [Подгрузка](pagination.md).

---

## Состояние наружу

### `sharedValues?: IAnchorListSharedValues`

Shared values, которые список публикует для worklet-логики. Заполняются только
те поля, которые переданы, — остальные не стоят ничего.

25 значений: смещение и скорость скролла, фаза жеста, размеры контента и
вьюпорта, флаги и расстояния до кромок, видимый диапазон, активные якоря
прилипания.

Полный перечень — [Состояние списка](state.md#sharedvalues).

### `state?: AnchorListState`

Состояние списка для JS: подписка с перерисовкой.

Создаётся через `useAnchorListState()` **вне** списка и читается через
`useAnchorListValue(state, name)`, в том числе из соседних компонентов.

Подписаться можно до монтирования списка: до этого значения `undefined`, дальше
подписки перевешиваются на стор списка.

Для анимаций — `sharedValues`.

### `viewabilityPairs?: IAnchorListViewabilityPair<TItem>[]`

Пороги видимости и их обработчики. Наборов может быть несколько: аналитике и
автовоспроизведению нужны разные пороги на одном и том же списке.

См. [Видимость элементов](viewability.md).

### `insetEnd?: SharedValue<number>`

Сколько низа вьюпорта занято не списком: панель ввода, клавиатура, безопасная
зона. От этого значения список сам:

- **ставит распорку в конце контента** — последняя строка останавливается над
  панелью, `scrollToEnd` и автоприлипание считаются без поправок;
- **вычитает отступ из выравнивания**
  ([`alignItemsAtEnd`](#alignitemsatend-boolean));
- **поднимает смещение** вместе с отступом, когда контент длиннее экрана;
- **отодвигает индикатор скролла**;
- **отодвигает якорь конечной кромки**. Набор прилипания может задать свой
  `offset` — он приоритетнее.

Тип — shared value: всё перечисленное считается на UI-потоке и едет с
клавиатурой в один кадр.

Safe area уже входит в значение, поэтому авто-подстройка инсетов индикатора
(`automaticallyAdjustsScrollIndicatorInsets`) отключается.

Полностью — [Отступы и клавиатура](insets.md).

---

## События

| Проп | Когда вызывается |
| --- | --- |
| `onLoad?: () => void` | Первая раскладка завершена, стартовый скролл применён |
| `onLayout?: (event: LayoutChangeEvent) => void` | Размер вьюпорта изменился |
| `onContentSizeChange?: (width: number, height: number) => void` | Размер контента изменился |
| `onScrollBeginDrag?: () => void` | Палец лёг на экран: внешняя логика позиции обязана уступить жесту |
| `onScrollEndDrag?: () => void` | Палец отпущен; дальше возможна инерция |

Отдельного JS-`onScroll` нет: смещение отдаётся через
`sharedValues.scrollOffset` и живёт на UI-потоке. Кому нужны сами события —
`scrollHandlers`.

### `scrollHandlers?: IAnchorListScrollHandlers`

Worklet-обработчики фаз скролла: `onScroll`, `onBeginDrag`, `onEndDrag`,
`onMomentumBegin`, `onMomentumEnd`. Вызываются на UI-потоке каждым событием,
после того как список записал своё, и получают нативное событие как есть — с
резинкой за кромкой, без шага и зажима. Для телеметрии экрана,
pull-to-refresh, синхронизации баров. Каждый обработчик обязан быть worklet-ом.

---

## Стили и refs

### `style?: StyleProp<ViewStyle>`

Стиль **обёртки** списка: размеры и фон. Внутри обёртки, снаружи `ScrollView`,
живёт слой прилипших копий.

### `contentContainerStyle?: StyleProp<ViewStyle>`

Стиль контента внутри `ScrollView`: отступы вокруг элементов.

Отступы учитываются: начало строк список берёт по концу шапки, а шапка лежит
под `paddingTop` (`paddingLeft` у горизонтального), поэтому диапазон, кромки,
прилипание и переход к строке считаются от настоящего места строк.

**`gap` сюда не ставится.** Flexbox кладёт его между узлами контента — шапкой,
слоем строк, распорками, подвалом, — а этого сдвига список в раскладке не видит.
Зазоры задаются пропами [`gap`](#gap-number), `headerGap` и `footerGap`; в DEV
список предупреждает об этом один раз. `flexGrow` на контенте со строками
делает короткий список «длинным» — для пустого состояния список растягивает
контент сам, см. [`ListEmptyComponent`](#listemptycomponent-componenttypeunknown--reactelement--null).

### `keyboardShouldPersistTaps?: "always" | "never" | "handled"`

Касания при открытой клавиатуре — проп внутреннего `ScrollView`. По умолчанию
(`"never"`) первое касание только закрывает клавиатуру; `"handled"` пропускает
касание к кнопке строки или шапки (поиск в шапке списка).

### `decelerationRate?: "normal" | "fast" | number`

Замедление инерции — проп внутреннего `ScrollView`. Со снапом `"fast"` даёт
короткий бросок от точки к точке.

### `showsScrollIndicator?: boolean`

Индикатор прокрутки вдоль оси списка (`showsVerticalScrollIndicator` или
`showsHorizontalScrollIndicator` внутреннего `ScrollView` — по `horizontal`).
По умолчанию `true`.

### `bounces?: boolean`

Оттяжка за кромку на iOS, по умолчанию `false`. Включается под pull-to-refresh
и прочие эффекты резинки. Расчёт списка её не видит: в JS смещение уходит
зажатым в пределы контента, поэтому диапазон, компенсация и пороги кромок
считаются от того места, где контент остановится. Прилипание,
`sharedValues.scrollOffset` и `scrollHandlers` получают смещение как есть —
прилипшая шапка едет вместе с контентом, а `distanceFromStart` на время оттяжки
уходит в минус.

### `renderScrollView?: (scrollView: ReactElement) => ReactElement`

Обёртка вокруг внутреннего `ScrollView`. Получает готовый элемент и обязана
вернуть его ровно один раз. Нужна, когда жест должен работать одновременно с
нативным жестом самого скролла — например `GestureDetector` для
pull-to-refresh на Android: детектор цепляется к прямому ребёнку, и обёртка над
всем списком досталась бы внешней `View`, а не скроллу.

```tsx
<AnchorList
  renderScrollView={scrollView => (
    <GestureDetector gesture={gesture}>{scrollView}</GestureDetector>
  )}
/>
```

Двигать скролл внутри этой обёртки нельзя: слой прилипших копий живёт снаружи
`ScrollView` и остался бы на месте. Для сдвига — [`contentTranslate`](#contenttranslate-sharedvaluenumber).

### `contentTranslate?: SharedValue<number>`

Сдвиг списка вдоль оси скролла, px, — трансформом на UI-потоке. Двигает
`ScrollView` вместе со слоем прилипших копий: так контент едет за пальцем при
pull-to-refresh на Android, и прилипшая копия едет с ним, а не остаётся на
месте.

```tsx
const pull = useSharedValue(0); // ведёт жест протяжки

<AnchorList
  contentTranslate={pull}
  renderScrollView={scrollView => (
    <GestureDetector gesture={gesture}>{scrollView}</GestureDetector>
  )}
/>
```

Расчёт списка сдвига не видит: это не смещение скролла, а перенос всего слоя.
Задавайте проп на всё время жизни списка: с ним список кладёт скролл и слой
копий в общую `Animated.View`, и его появление или снятие перемонтирует
`ScrollView`.

### `refScrollView?: AnimatedRef<Animated.ScrollView>`

Ref нижележащего `ScrollView`. Нужен тем, кто двигает позицию с UI-потока —
например компенсации клавиатуры. Если не передан, список заводит свой.

### `ref?: React.Ref<IAnchorListRef>`

Императивный интерфейс списка — см. [Императивный API](imperative-api.md).

---

## Пропы ScrollView

Пропы внутреннего `ScrollView`, которыми список не распоряжается сам, задаются
прямо на списке и уходят в `ScrollView` как есть: `scrollEnabled`,
`nestedScrollEnabled`, `scrollsToTop`, `onScrollToTop`, `overScrollMode`,
`fadingEdgeLength`, `persistentScrollbar`, `indicatorStyle`,
`directionalLockEnabled`, `alwaysBounceVertical`, `alwaysBounceHorizontal`,
`canCancelContentTouches`, `testID`, доступность и прочие — тип
`AnchorListScrollViewProps`.

```tsx
<AnchorList scrollEnabled={!locked} nestedScrollEnabled keyboardDismissMode="none" />
```

`keyboardDismissMode` по умолчанию — `"interactive"` на iOS и `"on-drag"` на
Android: так контент едет за клавиатурой без рывка.

Не пропускаются — тип их не принимает, а без TypeScript список отбрасывает их на
рантайме (`AnchorListManagedScrollViewProp`):

| Пропы | Почему | Вместо них |
| --- | --- | --- |
| `onScroll`, `onMomentumScrollBegin`, `onMomentumScrollEnd`, `scrollEventThrottle` | Скролл обрабатывает список на UI-потоке | `scrollHandlers`, `sharedValues` |
| `onLayout`, `onContentSizeChange`, `onScrollBeginDrag`, `onScrollEndDrag`, `style`, `contentContainerStyle`, `horizontal`, `bounces`, `decelerationRate`, `keyboardShouldPersistTaps`, индикаторы | Свои пропы списка с тем же именем или своим вместо | Одноимённые пропы списка, `showsScrollIndicator` |
| `snapToOffsets`, `snapToInterval`, `snapToAlignment`, `snapToStart`, `snapToEnd`, `disableIntervalMomentum`, `pagingEnabled` | Снап считает список | [`snap`](#snap-ianchorlistsnaptitem) |
| `maintainVisibleContentPosition` | Удержанием позиции управляет список | [`maintainVisibleContentPosition`](#раскладка-и-позиция) списка |
| `contentInset`, `contentInsetAdjustmentBehavior`, `automaticallyAdjustContentInsets`, `automaticallyAdjustKeyboardInsets`, `automaticallyAdjustsScrollIndicatorInsets`, `scrollIndicatorInsets`, `contentOffset` | Сдвигают систему координат, в которой список считает раскладку | `insetEnd`, `initialScroll` |
| `stickyHeaderIndices`, `stickyHeaderHiddenOnScroll`, `StickyHeaderComponent`, `invertStickyHeaders` | Прилипание — своё | `sticky` |
| `refreshControl` | Протяжка собирается снаружи | `bounces`, `scrollHandlers`, `renderScrollView`, `contentTranslate` |
| `removeClippedSubviews` | Виртуализация — своя | — |
| `zoomScale`, `minimumZoomScale`, `maximumZoomScale`, `bouncesZoom`, `centerContent` | Зум меняет координаты контента | — |

---

## Таблица значений по умолчанию

| Проп | По умолчанию |
| --- | --- |
| `horizontal` | `false` |
| `bounces` | `false` |
| `showsScrollIndicator` | `true` |
| `keyboardShouldPersistTaps` | `"never"` (как у `ScrollView`) |
| `keyboardDismissMode` | `"interactive"` на iOS, `"on-drag"` на Android |
| `decelerationRate` | `"normal"` (как у `ScrollView`) |
| `drawDistance` | `400` |
| `scrollThrottleDistance` | `24` |
| `gap` | `0` |
| `headerGap` | `gap` |
| `footerGap` | `gap` |
| `recycleItems` | `false` |
| `alignItemsAtEnd` | `false` |
| `onStartReachedThreshold` | `0.5` |
| `onEndReachedThreshold` | `0.5` |
| `maintainScrollAtEndThreshold` | `0.1` |
| `maintainVisibleContentPosition.data` | `false` |
| `maintainVisibleContentPosition.size` | `false` |
| `maintainScrollAtEnd.animated` | `false` |
| `maintainScrollAtEnd.onlyWhenAtEnd` | `false` |
| `sticky[].mode` | `"container"` |
| `sticky[].offset` | высота распорки `insetEnd` у конечной кромки, `0` у начальной |
| `sticky[].limitInset` | `0` |
| `getItemType` | все строки одного типа |
| `itemsAreEqual` | сравнение по ссылке |

Значения, которыми список распоряжается сам и которые нельзя настроить:
`scrollEventThrottle` (1 мс), `keyboardDismissMode`
(`interactive` на iOS, `on-drag` на Android), рост буфера отрисовки со скоростью,
шаг пересчёта диапазона (24 px), один круг страховки первого показа (150 мс,
до десяти дополнительных кругов, пока идёт начальная раскладка).
