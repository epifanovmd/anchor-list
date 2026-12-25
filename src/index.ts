/**
 * `AnchorList` — виртуализированный список для React Native.
 *
 * Удерживает видимую позицию при изменениях выше вьюпорта, прилипает якорями к
 * обеим кромкам и отдаёт своё состояние на UI-поток.
 *
 * Наружу выходит только то, чем списком пользуются: сам компонент, его типы,
 * два способа читать состояние списка — `sharedValues` для UI-потока и
 * `useAnchorListState` для JS — и состояние отдельной ячейки,
 * `useAnchorListItemState`, переживающее переработку контейнера. Внутренности (контейнеры, пул, метрики, стор,
 * компенсация позиции) остаются внутри: они меняются вместе с реализацией, и
 * опираться на них нельзя.
 */
export { AnchorList } from "./components";
export {
  useAnchorListItemHighlight,
  useAnchorListItemReveal,
  useAnchorListItemState,
  useAnchorListItemVisibility,
  useAnchorListState,
  useAnchorListValue,
} from "./hooks";
export type {
  AnchorListSignalMap,
  AnchorListSignalName,
  IAnchorListSignals,
} from "./model";
export {
  AnchorListSizeCache,
  AnchorListState,
  createAnchorListSizeCache,
} from "./model";
export * from "./types";

/**
 * Диагностика: восемь каналов по числу механик, все устроены одинаково.
 *
 * Канал объявляет события, событие — свои величины, каждая величина подписана;
 * из тех же объявлений собирается справка, поэтому она не может разойтись с
 * тем, что печатается. Всё выключено по умолчанию.
 *
 * ```ts
 * anchorListDebug.help();       // какие каналы бывают и что в них
 * setAnchorListDebug("mvcp");   // включить одну механику
 * ```
 */
export type { AnchorListDebugChannel, AnchorListDebugSpec } from "./debug";
export { anchorListDebug, setAnchorListDebug } from "./debug";

/**
 * Замер производительности списка.
 *
 * Отдельная от диагностики система и с другим вопросом: диагностика объясняет
 * один кадр, замер — сколько всё это стоило за окно и сравнимо ли с прошлым
 * прогоном. Метрики подписаны в каталоге: `anchorListPerf.help()`.
 *
 * Выключен по умолчанию и стоит одной проверки флага на точку замера. Включается
 * на время стенда: `anchorListPerf.start(label)` или `useAnchorListPerf(label)`.
 * Отчёт можно забрать себе — `anchorListPerf.setSink(...)`, — чтобы рисовать
 * числа на экране, а не читать их в логе.
 */
export type {
  ListPerfCounter as AnchorListPerfCounter,
  ListPerfStat as AnchorListPerfStat,
  IFrameStats as IAnchorListFrameStats,
  IListPerfReport as IAnchorListPerfReport,
  IListPerfStatValue as IAnchorListPerfStatValue,
  IListPerfWindow as IAnchorListPerfWindow,
} from "./perf";
export {
  listPerf as anchorListPerf,
  useListPerf as useAnchorListPerf,
} from "./perf";
