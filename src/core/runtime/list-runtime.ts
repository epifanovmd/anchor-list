import {
  initialDebug,
  layoutDebug,
  logInitialMeasure,
  logInitialMissing,
  logLayoutBlank,
  logLayoutContent,
  logLayoutMeasure,
  logLayoutRange,
  logMvcpRelease,
  logMvcpSkip,
  logScrollEvent,
  logScrollJump,
  logScrollRest,
  logScrollStale,
  scrollDebug,
  signed,
} from "../../debug";
import type {
  IAnchorListStickyGeometry,
  IContainerRequest,
  IListDataChange,
} from "../../model";
import { ContainerPool, ListMetrics, ListStore } from "../../model";
import type { IListPerfRecorder, IScreenNode } from "../../perf";
import { listPerf, perfNow } from "../../perf";
import type {
  AnchorListHighlight,
  IAnchorListHighlightOptions,
  IAnchorListScrollAnchor,
} from "../../types";
import { ItemSource } from "../data";
import type { IEdgeCheckContext, ListEdge } from "../edges";
import { EdgeThresholds } from "../edges";
import type { IAnchorListRange } from "../layout";
import {
  AnchoredEndSpace,
  BindBudget,
  collectContainerRequests,
  computeVisibleRange,
  ContainerBinder,
  ContentSize,
  EMPTY_RANGE,
  getRangeLookahead,
  isOverrunning,
  isVisibleFirstJump,
  LayoutScheduler,
  limitNewRequests,
  RenderReadiness,
  ResizeTransition,
} from "../layout";
import {
  getCompensationSpeedLimit,
  isPastCompensationSpeed,
  MaintainVisibleContentPosition,
} from "../mvcp";
import type { IAlignMotion, IScrollAdapter } from "../scroll";
import {
  computeSnapOffsets,
  getItemScrollOffset,
  haveSameSnapOffsets,
  InitialOffsetResolver,
  InitialScroll,
  ItemHighlight,
  MaintainScrollAtEnd,
  ProgrammaticScroll,
  resolveFreshOffset,
  ScrollVelocityTracker,
  shouldDeferScrollPass,
} from "../scroll";
import { StickyAnchors, StickyPublisher } from "../sticky";
import { ViewabilityTracker } from "../viewability";
import type { IAnchorListRuntimeProps } from "./runtime-props";
import { ScreenProbe } from "./screen-probe";

/**
 * Ближе к началу контента сдвиг раскладкой не держится: доля экрана и время.
 *
 * Время — запас на бросок: за него сдвиг должен дойти до нативного слоя, иначе
 * лента упёрлась бы в нативный ноль, за которым строки ещё есть.
 */
const HELD_HEADROOM_SCREENS = 0.5;
const HELD_HEADROOM_MS = 120;
/** Пауза между проверками, что лента встала, мс. */
const HELD_SETTLE_MS = 60;

/** Сколько строк вплотную к видимым ждёт замера, когда история задела экран. */
const AWAIT_NEAR_ANCHOR = 4;

/** Меньшая незакрытая полоса — округление раскладки, а не дыра в кадре. */
const MIN_BLANK_PX = 1;

/**
 * Меньшее расхождение своей высоты контента с нативной — округление раскладки.
 *
 * Yoga кладёт раскладку на сетку пикселей, а список складывает высоту из
 * дробных замеров: доли точки расходятся всегда и ни о чём не говорят.
 */
const MIN_CONTENT_DIFF_PX = 0.5;

/**
 * Во сколько раз дельта события должна разойтись с прошлой, чтобы считаться
 * рывком.
 *
 * Сравнение относительное, а не пороговое: на медленном чтении рывком выглядит
 * и десяток точек, а на броске полсотни — обычный ход. Втрое — это уже не
 * ускорение пальца, а разрыв в потоке событий.
 */
const JUMP_RATIO = 3;

/**
 * Добавка к сравнению рывка, px.
 *
 * Без неё дельта в пару точек после дельты в полточки считалась бы рывком: у
 * стоящего списка отношение соседних дельт бессмысленно.
 */
const JUMP_MIN_PX = 8;

/**
 * С каким весом новая дельта входит в обычный ход.
 *
 * Сравнивать с одной прошлой дельтой нельзя: события приходят неравномерно, и
 * посреди ровной прокрутки попадается мелкое — короткий промежуток между двумя
 * кадрами. Следующее за ним обычное событие оказывалось бы втрое больше и
 * объявлялось рывком, хотя палец шёл ровно. Усреднение держит «обычный ход» на
 * уровне последних нескольких событий, а не последнего.
 */
const JUMP_SMOOTHING = 0.3;

/**
 * Через сколько тишины скролл считается остановившимся, мс.
 *
 * Скорость публикуется только на событии скролла, а когда список встал, событий
 * больше нет — и последнее значение осталось бы снаружи навсегда. Само оно не
 * затухает: счётчик считает средневзвешенное по уже собранной истории, и без
 * новых точек ответ не меняется.
 *
 * Порог взят чуть больше кадра с запасом на пропуски: события уходят в JS
 * шагами по пикселям, и на медленном движении пауза между ними легко
 * перерастает кадр. Ждать дольше незачем — «список стоит» должно доезжать
 * наружу быстрее, чем это заметит глаз.
 */
const SCROLL_IDLE_MS = 120;

/**
 * Расчётное ядро списка.
 *
 * Зачем нужно: диапазон отрисовки, позиции и привязка контейнеров считаются
 * здесь, вне React. В дерево уходят только адресные сигналы стора, поэтому
 * скролл и измерения не перерисовывают список целиком — перерисовывается только
 * затронутый контейнер.
 *
 * Что делает сам: почти ничего. Ядро — координатор: оно держит смещение,
 * размер вьюпорта и текущий диапазон, а всю содержательную работу делают
 * отдельные части. Здесь живёт только то, что связывает их между собой, —
 * порядок вызовов, от которого зависит, увидит пользователь прыжок или нет.
 *
 * Ключевые связки, каждая из которых была отдельной проблемой:
 * - {@link setProps} снимает якорь **до** смены данных и восстанавливает
 *   позицию **после**: якорь обязан помнить раскладку до изменения;
 * - {@link setItemSize} копит измерения до конца кадра, но якорь снимает сразу
 *   — база компенсации должна относиться к состоянию до первого изменения пачки;
 * - {@link restoreVisiblePosition} считает раскладку дважды и в одном
 *   синхронном проходе с записью позиций;
 * - {@link setScroll} отбрасывает события, отправленные до применения сдвига,
 *   считает проход по живому смещению UI-потока и сливает события кадра в один
 *   проход: нативный слой шлёт их чаще, чем JS успевает отрисовать кадр, и
 *   лишний проход — это работа, которую никто не увидит;
 * - {@link flushLayout} — тот же проход, поэтому отложенный проход того же
 *   кадра после него не выполняется.
 */
/** Мгновенный переход, ждущий отрисовки своих строк. */
interface ILanding {
  /** Куда переезжать; `undefined` — цели больше нет в данных. */
  resolve: () => number | undefined;
  /** Строки, которые будут видны после переезда: монтируются заранее. */
  indices: number[];
  /** Держать цель на месте, пока над ней доезжают замеры. */
  hold?: boolean;
  /** Чем переезжать; без него — мгновенным скроллом к `resolve`. */
  go?: () => void;
  /** Что делать, когда переезд дошёл до экрана: доехать анимацией. */
  then?: () => void;
  /** Мгновенного переезда нет: измерить путь и сразу ехать анимацией. */
  isGlide?: boolean;
  frames: number;
  frame?: number;
  /** На каком кадре ушёл переезд, если ждётся продолжение. */
  landed?: number;
}

/** Меньшая смена прижатия — округление сложения, px. */
const MIN_ALIGN_CHANGE = 0.01;
/** Слой там, куда его поставила раскладка. */
const NO_ALIGN_MOTION: IAlignMotion = { inset: 0, motion: 0 };
/** Дальше стольких экранов анимированный переход начинается прыжком. */
const ANIMATED_FAR_SCREENS = 3;
/** Сколько экранов пути к далёкой цели проходится анимацией. */
const ANIMATED_TAIL_SCREENS = 1.5;
/** Меньше стольких кадров строки цели ещё не дошли до экрана. */
const LANDING_MIN_FRAMES = 2;
/** Сколько после смены размеров вьюпорта строки переверстываются, мс. */
const REFLOW_MS = 400;
/**
 * Меньший сдвиг между событиями — шум округления, а не движение, px.
 *
 * Больше физического пикселя: до него округляет смещение Android.
 */
const MIN_DIRECTION_PX = 1;
const NO_INDICES: number[] = [];
/** Дольше стольких кадров переход не ждёт замеров своих строк. */
const LANDING_MAX_FRAMES = 6;
/** Столько после прыжка ещё приходят события со старого места, мс. */
const JUMP_EVENT_MS = 150;
/** Сколько после подмены данных переход считается её частью, мс. */
const LOST_SCREEN_MS = 50;
/** Сколько после перехода строка цели держится на месте при замерах выше, мс. */
const LANDED_HOLD_MS = 600;
/** На сколько каждый замер над целью продлевает удержание, мс. */
const LANDED_EXTEND_MS = 400;
/** Дольше этого после переезда удержание не держится, мс. */
const LANDED_HOLD_LIMIT_MS = 2000;

export class ListRuntime<TItem> {
  readonly store: ListStore;
  readonly metrics: ListMetrics;
  readonly pool = new ContainerPool();

  private props: IAnchorListRuntimeProps<TItem>;
  private readonly items: ItemSource<TItem>;

  /**
   * Смещение скролла в координатах раскладки элементов.
   *
   * Не то же, что `contentOffset`: над элементами лежит шапка, и нативное
   * смещение больше на её высоту. Внутри всё считается в координатах элементов
   * — с ними сравниваются позиции строк; наружу отдаётся `contentOffset`.
   */
  private scroll = 0;
  /** Размер вьюпорта вдоль оси скролла. */
  private scrollLength = 0;
  private range: IAnchorListRange = { ...EMPTY_RANGE };

  private readonly velocity = new ScrollVelocityTracker();
  private readonly edges: EdgeThresholds;
  private readonly maintainAtEnd: MaintainScrollAtEnd;
  private readonly mvcp: MaintainVisibleContentPosition;
  private readonly sticky: StickyAnchors;
  private readonly stickyPublisher: StickyPublisher;
  private readonly viewability: ViewabilityTracker<TItem>;
  private readonly binder: ContainerBinder;
  private readonly resize: ResizeTransition;
  /** Рост принят на подъезде к концу: доехала ли лента, станет ясно в покое. */
  private approachedEnd = false;
  /** Свойство платформы: пропы обновляются без него. */
  private readonly clampsEachCommit: boolean;
  /** Недавний прыжок: события с места до него ещё могут прийти. */
  private jumped: { from: number; to: number; until: number } | undefined;
  /** Смещение и сдвиг, с которыми нативный слой примет ещё не ушедший коммит. */
  private uncommitted: { offset: number; adjust: number } | undefined;
  /** Ленту ведёт жест или его инерция — до первого покоя. */
  private isDriven = false;
  /** Сдвиг, с которым строки разложены в дереве. */
  private boundHeldShift = 0;
  /** До этого времени размеры меняет поворот экрана, а не содержимое. */
  private reflowUntil = 0;
  /** Сколько новых строк запаса успевает к кадру; см. {@link BindBudget}. */
  private readonly budget = new BindBudget(perfNow);
  /** Счёт этого списка в общем замере. */
  readonly perf: IListPerfRecorder;
  /** Что нарисовано — для замера. */
  readonly screen: ScreenProbe;
  /** Проход, добирающий отложенные строки запаса. */
  private fillPass: number | undefined;
  private readonly scheduler: LayoutScheduler;
  private readonly contentSize: ContentSize;
  private readonly endSpace: AnchoredEndSpace;
  private readonly readiness: RenderReadiness;
  private readonly initialOffset: InitialOffsetResolver;
  private readonly initialScroll: InitialScroll;
  private readonly programmatic: ProgrammaticScroll;
  private readonly highlight: ItemHighlight;

  private adapter: IScrollAdapter | undefined;
  private readAlign: () => IAlignMotion = () => NO_ALIGN_MOTION;
  /** Кромка, разблокированная текущим жестом. */
  private allowedEdge: ListEdge | undefined;
  /** Контейнеры уже прошли первую раскладку — до этого прилипать не к чему. */
  private didLayout = false;
  /** Идёт удержание позиции: замер пустот в это время не имеет смысла. */
  private restoring = false;
  /**
   * В этом кадре уже был проход по событию скролла: следующие события кадра
   * сливаются в отложенный проход. Сбрасывается на границе кадра.
   *
   * Граница — кадр, а не время с прошлого прохода. Проходы начала кадра —
   * отложенный и применение замеров — идут по смещению, которое скролл уже
   * покинул, и событию, пришедшему следом, есть что делать. Считай их проходом
   * этого кадра — событие откладывалось бы снова, и раскладка, однажды
   * отстав, так и шла бы на кадр позади скролла.
   */
  private passedInFrame = false;
  /** Сброс {@link passedInFrame} на границе кадра. */
  private frameReset: number | undefined;
  /**
   * Время последнего применения замеров.
   *
   * Отложенному проходу оно заменяет его: посчитано по живому смещению того же
   * кадра.
   */
  private lastFlushAt = 0;
  /** Отложенный на следующий кадр проход. */
  private deferredPass: number | undefined;
  /** Ожидание тишины, после которой скорость обнуляется. */
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Список стоит: событий скролла не было дольше {@link SCROLL_IDLE_MS}.
   *
   * От этого зависит запас подрезки — см. {@link bindContainers}.
   */
  private atRest = true;
  /** Направление последнего движения: +1 к концу списка, -1 к началу. */
  private scrollDirection = 0;
  /**
   * Скролл скачет за событие дальше запаса вперёд: проходы держат только
   * видимое.
   *
   * Снимается первым событием короче экрана и остановкой скролла — не кадром
   * позже: при непрерывных скачках такой кадр приходит между двумя событиями,
   * и полный запас, отрисованный в нём, снова не успевал бы к кадру. См.
   * {@link isVisibleFirstJump}.
   */
  private visibleFirst = false;
  /**
   * Входы последнего расчёта точек снапа: пересчёт — только при их смене.
   *
   * Расчёт идёт по всем строкам, а проходов, пока список стоит, много —
   * каждый замер. Сравниваются по ссылке: ревизия раскладки меняется на любом
   * замере и смене данных.
   */
  private snapInputs: unknown[] | undefined;
  /**
   * Смещение предыдущего события скролла — им определяется направление.
   *
   * Отдельно от применённого смещения: то могло быть подменено живым, и тогда
   * направление переворачивалось бы через событие. См. {@link resolveFreshOffset}.
   */
  private lastEventOffset: number | undefined;
  /**
   * Обычный сдвиг за событие: сглаженное среднее последних дельт.
   *
   * С ним сравнивается очередная дельта при поиске рывка. `undefined` — список
   * стоял, и сравнивать не с чем: первое движение из покоя рывком не бывает.
   */
  private usualEventDelta: number | undefined;
  /**
   * Об отсутствующем ключе стартовой позиции уже сказано.
   *
   * Проверка идёт на каждой попытке доводки, а сообщить нужно один раз: это
   * событие про снимок, а не про кадр.
   */
  private missingTargetReported = false;
  /** Меняется только когда данные или геометрия требуют полной публикации. */
  private layoutRevision = 0;
  /**
   * Был ли список у конца до первого замера пачки.
   *
   * Снимается вместе с первым замером, а не читается при применении: между ними
   * нативный слой успевает прислать размер контента, пороги пересчитываются по
   * уже выросшим строкам, и флаг отвечает «не у конца» — ровно из-за того
   * сообщения, к которому и надо доехать.
   */
  private atEndBeforeMeasure: boolean | undefined;
  /** Сдвиг, принятый раскладкой вместо скролла; см. {@link absorbShift}. */
  private heldShift = 0;
  /** Нативный слой смонтировал узел компенсации и увидит его сдвиг. */
  private isAnchorMounted = true;
  /** Палец на экране или ещё не кончилась инерция после него. */
  private touching = false;
  /** Нативное смещение из последнего события — у начала сдвиг не держится. */
  private nativeOffset = 0;
  private settleOffset: number | undefined;
  /** До этого момента переход считается открытием другого места. */
  private lostScreenUntil = 0;
  private revealFrame: number | undefined;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private requestRevision = 0;
  /**
   * Мгновенный переход, ждущий отрисовки своих строк; см. {@link scrollToIndex}.
   */
  /**
   * До какого момента строка, к которой перешли, держится на месте при замерах
   * строк выше неё; см. {@link shouldCompensateSize}.
   */
  private landedUntil = 0;
  /** Дальше этого момента окно удержания не продлевается. */
  private landedLimit = 0;
  private landedTimer: ReturnType<typeof setTimeout> | undefined;
  private landing: ILanding | undefined;
  /** Ключи строк, через которые лента едет анимацией. */
  private path: string[] = [];
  private requestCache:
    | {
        start: number;
        end: number;
        pinned: number[];
        pending: number[];
        landing: number[];
        revision: number;
        requests: IContainerRequest[];
      }
    | undefined;

  constructor(store: ListStore, props: IAnchorListRuntimeProps<TItem>) {
    this.store = store;
    this.clampsEachCommit = props.clampsEachCommit ?? false;
    this.props = props;
    this.metrics = new ListMetrics({
      estimatedItemSize: props.estimatedItemSize,
      sizeCache: props.sizeCache,
      pixelRatio: props.pixelRatio,
      shiftStep: props.shiftStep,
    });

    const adapter = () => this.adapter;

    this.perf = listPerf.createRecorder(() => this.props.perfLabel);
    this.items = new ItemSource({
      metrics: this.metrics,
      getAwaitLimit: change => this.getAwaitLimit(change),
    });
    this.scheduler = new LayoutScheduler(() => this.flushLayout(), this.perf);
    this.contentSize = new ContentSize({
      // Распорку список тоже раскладывает сам: её сжатие под растущей строкой
      // нативной высоты не меняет, и замера о нём не будет.
      metrics: { getTotalSize: () => this.getOwnSize() },
      isFlushPending: () => this.scheduler.isPending(),
    });

    this.edges = new EdgeThresholds(this.edgeOptions());
    this.maintainAtEnd = new MaintainScrollAtEnd(this.maintainOptions());
    this.programmatic = new ProgrammaticScroll({ adapter });
    this.highlight = new ItemHighlight({
      store,
      getIndexByKey: key => this.metrics.getIndexByKey(key),
      getRange: () => this.range,
    });

    this.mvcp = new MaintainVisibleContentPosition({
      perf: this.perf,
      store,
      metrics: this.metrics,
      adapter,
      getScroll: () => this.scroll,
      getScrollLength: () => this.scrollLength,
      // В координатах элементов, как и смещение выше: иначе граница скролла,
      // посчитанная из этой высоты, разъедется со смещением на высоту шапки.
      getContentSize: () => this.contentSize.get() - this.getContentOrigin(),
      getMinScroll: () => -this.getContentOrigin(),
      shouldRestorePosition: index => this.canAnchorAt(index),
      absorb: applied => this.absorbShift(applied),
      shiftStep: props.shiftStep,
    });

    this.sticky = new StickyAnchors({ metrics: this.metrics });
    this.sticky.setConfigs(props.sticky);
    this.stickyPublisher = new StickyPublisher({ store, anchors: this.sticky });

    this.viewability = new ViewabilityTracker<TItem>({
      metrics: this.metrics,
      getItem: index => this.props.data[index],
    });
    this.viewability.setPairs(props.viewabilityPairs);

    this.binder = new ContainerBinder({
      perf: this.perf,
      store,
      metrics: this.metrics,
      pool: this.pool,
      getItem: index => this.props.data[index],
      itemsAreEqual: (prev, next, index) =>
        prev !== undefined &&
        next !== undefined &&
        (this.props.itemsAreEqual?.(prev as TItem, next as TItem, index) ??
          false),
      getStickyLimit: index => this.getStickyLimit(index),
      pixelRatio: props.pixelRatio,
      getHeldShift: () => this.heldShift,
      isRevealing: key => this.resize.isRevealing(key),
    });

    this.resize = new ResizeTransition({
      store,
      metrics: this.metrics,
      pool: this.pool,
      getDuration: () => this.props.resizeDuration ?? 0,
      getVisibleKeys: () => this.getVisibleKeys(),
      onSettled: () => {
        this.layoutRevision++;
        this.calculateItemsInView();
      },
    });

    this.endSpace = new AnchoredEndSpace({
      store,
      metrics: this.metrics,
      getConfig: () => this.props.anchoredEndSpace,
      getScrollLength: () => this.scrollLength,
      getFooterSize: () => this.store.peek("footerSize") ?? 0,
    });

    this.initialOffset = new InitialOffsetResolver({
      metrics: this.metrics,
      getTarget: () => this.props.initialScroll,
      getScrollLength: () => this.scrollLength,
      getInsetEnd: () => this.readAlign().inset,
      getContentSize: () => this.contentSize.get(),
      getContentOrigin: () => this.getContentOrigin(),
      isContentMeasured: () => this.contentSize.hasMeasured(),
      getLayoutRevision: () => this.layoutRevision,
      getDrawDistance: () => this.props.drawDistance,
    });
    this.initialScroll = new InitialScroll({
      getTarget: () => this.getInitialTarget(),
      resolveOffset: () => this.initialOffset.resolve(),
      // Через ту же пометку, что и остальной программный скролл: доводка
      // стартовой позиции — переезд списка, а не движение пользователя.
      scrollToOffset: offset => this.programmatic.toOffset(offset, false),
      isTargetSettled: () => this.initialOffset.isSettled(),
      // Живое смещение, а не событие: доводка идёт по кадрам, а событие о
      // прошлой команде могло ещё не дойти — по нему список «не доехал» всегда.
      getLiveOffset: () => this.adapter?.getOffset?.(),
      describeTarget: () => this.initialOffset.describe(),
      onFinished: () => {
        this.store.set("readyToRender", true);
        this.screen.onReveal();
        this.props.onLoad?.();
        this.highlightInitialTarget();
        // Пока доводилась позиция, пороги молчали. Без перепроверки короткий
        // список, открытый у кромки, не попросил бы следующую страницу до
        // первого события скролла, а прокручивать ему может быть нечего.
        this.checkThresholds();
      },
    });
    this.readiness = new RenderReadiness({
      metrics: this.metrics,
      getRange: () => this.range,
      getCount: () => this.items.getCount(),
      hasInitialTarget: () => this.getInitialTarget() !== undefined,
      getLayoutRevision: () => this.layoutRevision,
      isPending: () => this.initialScroll.isActive(),
      finish: (cause, rounds) => this.initialScroll.finish(cause, rounds),
    });

    this.screen = new ScreenProbe({
      metrics: this.metrics,
      pool: this.pool,
      getContentOrigin: () => this.getContentOrigin(),
      getScroll: () => this.scroll,
      getVisibleLength: () => this.scrollLength - this.readAlign().inset,
      isLayoutPending: () => this.scheduler.isPending(),
      isRevealed: () => this.store.peek("readyToRender") === true,
      isTouching: () => this.touching,
      isFollowingEnd: () =>
        this.props.maintainScrollAtEnd &&
        (this.store.peek("isWithinMaintainScrollAtEndThreshold") ?? false),
      isSticky: index =>
        this.props.sticky?.some(({ indices }) => indices.includes(index)) ??
        false,
      takeDataMark: () => listPerf.takeDataMark(),
    });

    this.items.apply(props.data, props);
  }

  /**
   * Стартовая позиция, которую ещё имеет смысл доводить.
   *
   * Ключ, которого нет в уже загруженных данных, — не цель: строку удалили
   * между снимком и открытием, и ждать её — держать список скрытым до
   * страховки. Такая цель снимается, и показом распоряжаются замеры, как без
   * `initialScroll`. Пустые данные целью не считаются потерянной — см.
   * {@link InitialOffsetResolver.isTargetMissing}.
   */
  private getInitialTarget() {
    const target = this.props.initialScroll;

    if (target === undefined || !this.initialOffset.isTargetMissing()) {
      return target;
    }

    if (!this.missingTargetReported && target.type === "key") {
      this.missingTargetReported = true;
      logInitialMissing({ key: target.key, count: this.items.getCount() });
    }

    return undefined;
  }

  /**
   * Скольким строкам правки ждать замера, прежде чем занять место.
   *
   * Ждущая строка места не занимает, и лента сдвигается один раз — на её
   * настоящую высоту. Вставшая по оценке сдвигает дважды: на оценку и на
   * поправку, — и в стоящей ленте это видно дрожанием. Поэтому, пока лента
   * стоит, строки у экрана ждут.
   *
   * В движении размен обратный. Ждущая строка монтируется сразу, и разом
   * смонтированная страница — это пропущенные кадры посреди броска, а поправку
   * там принимает раскладка, видимые строки она не трогает. Ждут лишь
   * ближайшие, и только если правка задела экран: так приходит история того же
   * дня, чей разделитель встаёт выше неё.
   *
   * Далеко от экрана не ждёт никто: ниже запаса строки лишь удлиняют контент, а
   * до верхних дойдёт запас. Но это верно, только если список держит позицию и
   * при смене данных, и при замерах, — иначе контент сдвинулся бы на экран.
   *
   * Границы — по прежним данным: индексы правки до её начала те же, а конец
   * считается по ушедшим строкам.
   */
  private getAwaitLimit({ start, removed }: IListDataChange): number {
    if (start > this.range.endBuffered + 1) return 0;
    if (
      !this.props.maintainVisibleContentPositionData ||
      !this.props.maintainVisibleContentPositionSize
    ) {
      return Infinity;
    }

    const end = start + removed;

    if (!this.isMoving()) return end < this.range.startBuffered ? 0 : Infinity;
    if (end <= this.range.start) return 0;

    return end <= this.mvcp.getAnchorIndex() ? AWAIT_NEAR_ANCHOR : Infinity;
  }

  /** Привязка к нативному скроллу; вызывается при монтировании списка. */
  setAdapter(adapter: IScrollAdapter | undefined): void {
    this.adapter = adapter;

    // Первая раскладка могла прийти до пассивного эффекта React, которым
    // подключается ScrollView. Невыполненная тогда команда попыткой не считается
    // и повторяется сразу после появления адаптера.
    if (adapter) this.initialScroll.apply();
  }

  /** Откуда узнавать, как слой сдвинут прямо сейчас; до первой раскладки. */
  setAlignReader(read: () => IAlignMotion): void {
    this.readAlign = read;
  }

  /** Текущий диапазон отрисовки и его буферизованные границы. */
  getRange(): IAnchorListRange {
    return this.range;
  }

  /** Элемент данных по индексу. */
  getItemAt(index: number): TItem | undefined {
    return this.props.data[index];
  }

  /** Ключ элемента по индексу; undefined — индекса нет в данных. */
  getItemKeyAt(index: number): string | undefined {
    return index >= 0 && index < this.props.data.length
      ? this.items.getKey(index)
      : undefined;
  }

  /** Размер объявлен пропом: измерять такую строку не нужно. */
  isItemSizeFixed(key: string): boolean {
    return this.metrics.hasFixedSize(key);
  }

  /** Размер элемента известен точно — измерен или объявлен пропом. */
  isItemSizeKnown(key: string): boolean {
    return this.metrics.hasMeasured(key);
  }

  /** Точно известный размер элемента; undefined — есть только оценка. */
  getKnownItemSize(key: string): number | undefined {
    return this.metrics.getSizeByKey(key);
  }

  /** Переиспользовать поддерево ячейки между элементами одного типа. */
  shouldRecycleItems(): boolean {
    return !!this.props.recycleItems;
  }

  setContainerItemSize(id: number, key: string, size: number): void {
    if (this.pool.getBinding(id)?.key !== key) return;

    this.setItemSize(key, size);
  }

  /** Узел содержимого контейнера: у него замер спрашивает место строки. */
  addRowNode(id: number, node: IScreenNode): () => void {
    return this.screen.addNode(id, node);
  }

  /** Новая строка закоммичена: по ней считается, во что обходится строка. */
  onItemCommitted(): void {
    this.budget.onCommit();
  }

  /**
   * Геометрия якоря для слоя прилипших копий.
   *
   * В координатах элементов — тех же, в которых считается смещение прилипания.
   */
  getStickyGeometry(index: number): IAnchorListStickyGeometry | undefined {
    if (index < 0 || index >= this.items.getCount()) return undefined;

    return {
      position: this.metrics.getPosition(index) - this.heldShift,
      size: this.metrics.getSize(index),
      limit: this.getStickyLimit(index),
    };
  }

  /** Предел якоря в координатах слоя — тех же, что у его контейнера. */
  private getStickyLimit(index: number): number | undefined {
    const limit = this.sticky.getLimitOf(index);

    return limit === undefined ? undefined : limit - this.heldShift;
  }

  /** Высота всего, что раскладывает сам список: строки и распорка под ними. */
  private getOwnSize(): number {
    return this.getLayerSize() + (this.store.peek("anchoredEndSpaceSize") ?? 0);
  }

  /** Высота слоя строк: метрики без сдвига, принятого вместо скролла. */
  private getLayerSize(): number {
    return this.metrics.getTotalSize() - this.heldShift;
  }

  /** Смещение скролла в координатах контента — то же, что у нативного. */
  getScroll(): number {
    return this.scroll + this.getContentOrigin();
  }

  /** Размер вьюпорта вдоль оси скролла. */
  getScrollLength(): number {
    return this.scrollLength;
  }

  /** Скорость скролла, px/мс: положительная — к концу списка. */
  getVelocity(): number {
    return this.velocity.get();
  }

  /** Полная высота контента: элементы плюс шапка, подвал и распорки. */
  getContentSize(): number {
    return this.contentSize.get();
  }

  /** Замер высоты контента от ScrollView. */
  setContentSize(height: number): void {
    this.contentSize.setMeasured(height);
    // Замер строки уже в метриках, а места строк ещё прежние. Прижатие по новой
    // высоте подняло бы короткий чат на кадр раньше них; его опубликует
    // раскладка. Пока едет клавиатура, такой замер приходит каждый кадр.
    this.publishGeometry({ isAlignKept: this.scheduler.isPending() });

    if (layoutDebug.enabled) {
      const own = this.contentSize.get();
      const diff = height - own;

      // Совпавшие высоты — обычный ход дела: замер приходит каждый кадр
      // прокрутки, и строка о совпадении вытеснила бы из лога всё остальное.
      // Печатается только расхождение — то, из-за чего граница скролла
      // считается не по тому, что нарисовано.
      if (Math.abs(diff) >= MIN_CONTENT_DIFF_PX) {
        logLayoutContent({
          own,
          native: height,
          diff: signed(diff),
          items: this.metrics.getTotalSize(),
          header: this.store.peek("headerSize"),
          footer: this.store.peek("footerSize"),
          spacer: this.store.peek("anchoredEndSpaceSize"),
        });
      }
    }

    // Замер уточнил высоту контента — расстояния до кромок с ним тоже. Без
    // перепроверки короткая страница, пришедшая на место высокой заглушки,
    // считалась бы длинной до следующего события скролла. Пустой список не
    // перепроверяется: замер его шапки и заглушки — не повод для подгрузки.
    if (this.items.getCount() > 0) this.checkThresholds();
    // Стартовая позиция «в конец» ждала именно этого замера: без него конец
    // контента — это конец элементов, без подвала и распорок.
    this.initialScroll.apply();
    // Первый scrollToEnd мог опираться на оценки ещё не смонтированных строк.
    // Несколько onContentSizeChange от одной волны замеров склеиваются в одну
    // доводку: иначе отдельный scrollToEnd на каждую строку виден лестницей.
    this.programmatic.scheduleEndCorrection();
  }

  /**
   * Замер шапки списка.
   *
   * Конец шапки задаёт начало координат элементов. Пока она не измерена,
   * список считает её нулевой; с приходом замера нативное смещение не
   * меняется — сдвигается начало отсчёта, и раскладку нужно пересчитать.
   *
   * @param offset где шапка начинается в контенте. Над ней лежит отступ
   * контейнера контента (`contentContainerStyle.paddingTop`), и строки под
   * шапкой сдвинуты и на него: по одной высоте шапки диапазон, кромки,
   * прилипание и переход к строке промахивались ровно на этот отступ.
   */
  setHeaderSize(size: number, offset = 0): void {
    const origin = offset + size;
    const delta = origin - this.getHeaderEnd();

    this.store.set("headerSize", size);
    // Прилипание живёт на UI-потоке и складывать начало координат само не
    // может: позиции строк приходят к нему из раскладки, а смещение скролла —
    // нативное. Величина отдаётся сигналом, чтобы у обоих был один источник.
    this.store.set("contentOrigin", origin);

    if (delta === 0) return;

    this.scroll -= delta;
    this.calculateItemsInView();
    this.checkThresholds();
    this.initialScroll.apply();
  }

  /** Замер подвала списка. */
  setFooterSize(size: number): void {
    this.store.batch(() => {
      this.store.set("footerSize", size);
      this.endSpace.update();
    });
  }

  /**
   * Замер вьюпорта целиком.
   *
   * Вдоль оси скролла размер приходит отдельно ({@link setScrollLength}) — он
   * участвует в расчётах; ширина нужна только тем, кто строит поверх списка
   * собственную раскладку.
   */
  setScrollSize(width: number, height: number): void {
    const previous = this.store.peek("scrollSize");

    if (previous?.width === width && previous.height === height) return;

    // Сменился поперечный размер — поворот экрана: переверстаются все строки
    // разом, и это не их рост. Продольный меняет клавиатура, и он ни при чём.
    const isVertical = height === this.scrollLength;

    if (isVertical ? previous?.width !== width : previous?.height !== height) {
      this.reflowUntil = Date.now() + REFLOW_MS;
    }

    this.store.set("scrollSize", { width, height });
  }

  /**
   * Обновление пропов между рендерами.
   *
   * Смена данных — единственный случай, требующий полного прохода. Якорь
   * снимается до неё, по позициям старой раскладки, и восстанавливается сразу
   * после: разнести это по кадрам значит показать промежуточное состояние.
   */
  setProps(props: IAnchorListRuntimeProps<TItem>): void {
    const keys = Object.keys(props) as (keyof IAnchorListRuntimeProps<TItem>)[];

    if (
      keys.length === Object.keys(this.props).length &&
      keys.every(key => props[key] === this.props[key])
    ) {
      return;
    }

    // Снимается до применения данных: добавленная снизу строка сама уводит
    // список от конца, и прочитанный после неё флаг всегда скажет «не у конца».
    const wasAtEnd =
      this.store.peek("isWithinMaintainScrollAtEndThreshold") ?? false;
    const dataChanged = props.data !== this.props.data;
    const initialChanged = props.initialScroll !== this.props.initialScroll;
    const sourceChanged =
      dataChanged ||
      props.keyExtractor !== this.props.keyExtractor ||
      props.getItemType !== this.props.getItemType ||
      props.getFixedItemSize !== this.props.getFixedItemSize ||
      props.gap !== this.props.gap ||
      props.getItemGap !== this.props.getItemGap;
    const stickyChanged = props.sticky !== this.props.sticky;
    const rangeChanged = props.drawDistance !== this.props.drawDistance;
    // Прижатие короткого контента здесь не в счёт: оно выводится из высоты
    // контента и публикуется вместе с ней.
    const endSpaceChanged =
      props.anchoredEndSpace !== this.props.anchoredEndSpace;

    this.props = props;
    this.edges.setOptions(this.edgeOptions());
    this.maintainAtEnd.setOptions(this.maintainOptions());
    this.viewability.setPairs(props.viewabilityPairs);

    if (!sourceChanged && !stickyChanged && !rangeChanged && !endSpaceChanged) {
      if (initialChanged) {
        this.initialScroll.apply();
        this.readiness.reveal();
      }

      return;
    }

    const sizeBefore = this.getLayerSize();

    // Снятые места относятся к прежним данным: сначала — их раскладка.
    if (this.resize.isArmed()) this.scheduler.flush();

    const maintainData =
      sourceChanged &&
      props.maintainVisibleContentPositionData &&
      !this.initialScroll.isActive();

    if (maintainData) {
      this.mvcp.capture("данные");
    }

    const isAnimated = dataChanged && this.canAnimateLayout();

    if (dataChanged) this.screen.onDataChange();

    if (sourceChanged) {
      const visible = this.getVisibleKeys();

      this.uncommitted = {
        offset: this.scroll + this.getContentOrigin(),
        adjust: this.store.peek("scrollAdjust") ?? 0,
      };
      // Коммит с этими данными уйдёт в конце задачи: дальше считать от него.
      setTimeout(() => {
        this.uncommitted = undefined;
      }, 0);
      if (isAnimated) this.resize.captureLayout();
      this.items.apply(props.data, props);
      this.watchLostScreen(visible);
    }

    // Строго после данных: индексы прилипания адресуют именно их. Применить
    // новые индексы к прежним строкам — значит на мгновение назвать прилипающими
    // совсем другие места списка, и снятый в этот момент якорь окажется ложным.
    this.sticky.setConfigs(props.sticky);

    if (sourceChanged || stickyChanged) {
      this.layoutRevision++;
      this.requestRevision++;
    }

    this.store.batch(() => {
      const clamped = this.measureClamp(() => {
        if (maintainData) this.restoreVisiblePosition("данные");
        else this.calculateItemsInView();
      });

      if (isAnimated) this.resize.apply(clamped);
    });

    this.checkThresholds();
    if (initialChanged) this.initialScroll.apply();

    // Новый контент удлинил список: если пользователь стоял у конца, держим его
    // там. Правка строки его ещё не удлинила — о ней скажет замер.
    if (
      this.didLayout &&
      !this.initialScroll.isActive() &&
      (this.metrics.hasPending() || this.getLayerSize() !== sizeBefore)
    ) {
      this.followEnd(wasAtEnd);
    }
  }

  /**
   * Доехать до конца, если лента там стояла и её не уводят.
   *
   * «У конца» — это расстояние, а не намерение: первые точки жеста и начало
   * инерции прочь от конца ещё в пределах порога. Доезд в этот момент рвал бы
   * ленту из-под пальца.
   */
  private followEnd(wasAtEnd: boolean, heldEnd = false): void {
    // Ехать некуда: лента уже у конца. Или рост принят на подъезде к нему, и
    // расстояние не изменилось — новый доезд оборвал бы инерцию, а потом догонял
    // бы каждую порцию растущего сообщения.
    const isApproaching = heldEnd && this.isMoving();
    const isSettled =
      isApproaching ||
      (!this.metrics.hasPending() &&
        (this.store.peek("distanceFromEnd") ?? Infinity) < 1);

    if (isApproaching) this.approachedEnd = true;
    if (!this.isLeavingEnd() && !isSettled) this.maintainAtEnd.run(wasAtEnd);
  }

  /** Инерции до конца не хватило: добрать остаток, раз лента уже встала. */
  private finishApproach(): void {
    if (!this.approachedEnd) return;

    this.approachedEnd = false;
    this.followEnd(
      this.store.peek("isWithinMaintainScrollAtEndThreshold") ?? false,
    );
  }

  /** Список сам ведёт ленту в другое место — не к концу. */
  private isHeadingAway(): boolean {
    // Признак «у конца» в это время ещё прежний: его обновит событие, а замеры
    // новых строк приходят раньше.
    return (
      this.landing !== undefined ||
      (this.programmatic.isActive() && !this.programmatic.isTargetingEnd())
    );
  }

  /** Пока ход к концу ждал кадра, ленту увели: жестом, инерцией, переходом. */
  private isTakenAway(): boolean {
    return (
      this.touching ||
      (this.isDriven && this.scrollDirection < 0) ||
      this.isHeadingAway()
    );
  }

  /** Ленту держат или уводят от конца. */
  private isLeavingEnd(): boolean {
    return (
      this.touching ||
      this.isHeadingAway() ||
      // Вниз ленту везёт и нижний отступ: клавиатура закрылась, поле схлопнулось.
      // Без жеста это не уход от конца, и прилипание обязано работать.
      (this.isDriven &&
        this.scrollDirection < 0 &&
        !this.programmatic.isActive() &&
        !this.maintainAtEnd.isActive())
    );
  }

  /** Новый размер вьюпорта. */
  setScrollLength(length: number): void {
    if (this.scrollLength === length) return;

    this.scrollLength = length;
    this.store.set("scrollLength", length);
    this.publishGeometry();
    this.calculateItemsInView();
    this.checkThresholds();
    this.didLayout = true;
    this.initialScroll.apply();
    this.readiness.reveal();
    this.readiness.scheduleFallback();
  }

  /**
   * Новое смещение нативного скролла — `contentOffset`.
   *
   * `time` — момент самого события, снятый на UI-потоке. По умолчанию берётся
   * текущее время: так вызывают тесты и программный скролл, где событие и его
   * обработка — одно и то же.
   */
  setScroll(offset: number, time: number = Date.now()): void {
    // Событие — уже другая задача: коммит с прошлыми данными ушёл.
    this.uncommitted = undefined;

    if (this.isBeforeJump(offset)) return;

    // Событие отправлено до применения компенсации: его смещение уже устарело,
    // и принять его — значит откатить только что сделанный сдвиг. Проверяется
    // до подмены смещения: речь именно об этом событии.
    if (this.mvcp.isStaleScroll(offset - this.getContentOrigin())) {
      logScrollStale({ offset, current: this.getScroll() });

      return;
    }

    const ownShift = this.mvcp.takeConfirmedShift();

    if (ownShift !== 0) {
      this.velocity.shift(ownShift);
      if (this.lastEventOffset !== undefined) this.lastEventOffset += ownShift;
    }

    const previousEvent = this.lastEventOffset;

    this.lastEventOffset = offset;

    const fresh = resolveFreshOffset({
      offset,
      live: this.adapter?.getOffset?.(),
      // Первое событие направления не имеет — подменять по нему нечего.
      previous: previousEvent ?? offset,
      current: this.getScroll(),
      scrollLength: this.scrollLength,
    });
    const scroll = fresh - this.getContentOrigin();

    // Даже событие с тем же offset подтверждает мгновенный scrollTo. Проверять
    // равенство раньше нельзя: пометка осталась бы активной до таймаута и первый
    // настоящий жест считался бы продолжением программного переезда.
    const ownMove = this.programmatic.isActive();

    this.programmatic.onScrollEvent();
    // Переход доехал: его строки теперь в обычном диапазоне.
    if (this.landing && this.landing.frame === undefined) {
      this.landing = undefined;
    }

    if (this.scroll === scroll) {
      // Прыжок приехал туда, где раскладка его уже ждёт; кромки проверяются
      // здесь — до события подгрузка была закрыта самим переездом.
      if (ownMove) this.checkThresholds();

      return;
    }

    const startedAt = this.perf.enabled ? perfNow() : 0;
    const travelled = Math.abs(scroll - this.scroll);

    // Направление и скорость считаются по потоку событий, а не по применённому
    // смещению. Применённое склеено из двух источников: пока JS отстаёт больше
    // чем на полэкрана, вместо события берётся живое смещение UI-потока. В
    // момент, когда JS догоняет, подмена выключается и применённое возвращается
    // к своим часам — назад на величину бывшего отставания. Движение при этом
    // только вперёд, а счётчик показывал бы разворот: на инерции скорость
    // проскакивала в минус, а сторож отложенного прохода на кадр начинал
    // пропускать движение назад.
    //
    // Берётся сырой `contentOffset`, а не координаты элементов: он не зависит
    // от того, измерилась ли уже шапка, и на её замере не даёт скачка.
    // Доли точки направления не дают: событие о собственном сдвиге приходит с
    // округлением, и по остатку выходило бы, что ленту уводят от конца.
    const moved = offset - (previousEvent ?? offset);

    this.scrollDirection =
      Math.abs(moved) < MIN_DIRECTION_PX ? 0 : Math.sign(moved);
    this.scroll = scroll;
    this.nativeOffset = fresh;

    // Свой переезд — не движение пользователя. Скролл к позиции прыгает на
    // тысячи точек за одно событие, и посчитанная по нему скорость выходит
    // такой, какой палец не даёт. А по скорости список решает, раздувать ли
    // запас отрисовки и стоит ли компенсировать замеры: и то и другое ошиблось
    // бы разом, а на экране это дрожание после каждого перехода.
    if (ownMove) {
      this.velocity.reset();
      this.store.set("velocity", 0);
    } else {
      this.velocity.add(offset, time);
      this.store.set("velocity", this.velocity.get(time));
    }
    this.atRest = false;
    this.scheduleIdleVelocity();
    if (this.heldShift !== 0 && !this.canHoldShift(this.heldShift)) {
      this.releaseHeldShift();
    }

    // На скрабе слияние вредит: проход стоит доли миллисекунды, а каждый
    // пропущенный оставляет на экране картинку, отставшую на несколько экранов.
    if (scrollDebug.enabled) {
      this.reportScrollEvent(offset, previousEvent, ownMove);
    }

    const overrunning = isOverrunning(this.velocity.get(), this.scrollLength);

    if (overrunning) this.perf.count("passOverrun");

    // Свой переезд скачет по построению: у него своя доводка, и узкий
    // диапазон ему только помешал бы.
    this.visibleFirst =
      !ownMove &&
      isVisibleFirstJump(travelled, this.scrollLength, this.props.drawDistance);

    if (this.visibleFirst) this.perf.count("passVisibleFirst");

    const deferred = !overrunning && this.passedInFrame;

    if (deferred) {
      this.perf.count("passDeferred");
      this.deferPass();
    } else {
      // Замеры уже в раскладке, а компенсация по ним ждёт конца кадра: проход
      // до неё показал бы новые позиции без сдвига. Применение и есть проход —
      // по тому же, свежему смещению.
      if (!this.scheduler.flush()) this.runScrollPass();
      this.markPassInFrame();
    }

    // Пороги подгрузки считаются на каждом событии: они дёшевы, а отложить их
    // значит запоздать с запросом ровно там, где до кромки осталось меньше кадра.
    this.checkThresholds();

    if (this.perf.enabled) {
      this.perf.count("scrollEvents");
      this.perf.sample("scrollPx", travelled);
      this.perf.sample("velocity", Math.abs(this.velocity.get()));
      // Событие, отложившее проход, стоит одних порогов: считать его наравне с
      // выполненным проходом значит занижать цену прохода вчетверо.
      if (!deferred) this.perf.sample("scrollMs", perfNow() - startedAt);
      // Насколько JS отстал от нативного скролла к концу прохода: пустота в
      // кадре начинается там, где это отставание перерастает буфер отрисовки.
      this.perf.sample(
        "lagPx",
        Math.abs((this.adapter?.getOffset?.() ?? fresh) - fresh),
      );
    }
  }

  /**
   * Обнуление скорости, когда события кончились.
   *
   * Заводится на каждом событии заново: пока скролл идёт, срабатывать нечему.
   */
  private scheduleIdleVelocity(): void {
    if (this.idleTimer !== undefined) clearTimeout(this.idleTimer);

    this.idleTimer = setTimeout(() => {
      this.idleTimer = undefined;
      // История сбрасывается вместе со значением: следующее движение начнётся
      // с чистого листа, а не продолжит средневзвешенное через паузу.
      logScrollRest({ offset: this.scroll, velocity: this.velocity.get() });
      // Обычный ход забывается вместе со скоростью: следующее движение начнётся
      // с чистого листа, и сравнивать его с тем, как шёл прошлый жест, нечего.
      this.usualEventDelta = undefined;
      this.velocity.reset();
      this.scrollDirection = 0;
      this.store.set("velocity", 0);
      this.atRest = true;
      if (!this.touching) this.isDriven = false;
      this.visibleFirst = false;
      if (this.landing === undefined) this.path = [];
      // Запас подрезки снимается вместе с движением: пересчёт нужен, чтобы
      // строки вплотную за кадром снова закрылись своими границами.
      this.calculateItemsInView();
      this.settleHeldShift();
      this.finishApproach();
    }, SCROLL_IDLE_MS);
  }

  /** Начало жеста: направление решает, какая кромка может сработать снова. */
  onGestureBegin(): void {
    // Палец на экране — движение вот-вот начнётся, и запас подрезки нужен
    // раньше первого события скролла.
    this.atRest = false;
    this.touching = true;
    this.isDriven = true;
    this.jumped = undefined;
    this.approachedEnd = false;
    // Нативный слой читает точки снапа, когда палец отпускает экран: к этому
    // моменту они должны быть посчитаны по тому, что измерилось в полёте.
    this.publishSnapOffsets();
    this.allowedEdge = this.edges.beginGesture(this.velocity.get());
    // Список взяли в руки: доводка к концу обязана уступить жесту.
    this.maintainAtEnd.cancel();
    this.programmatic.cancel();
    this.cancelLanding();
    this.releaseLanded();
    // Цели переезда пользователь уже не увидит — подсвечивать её незачем.
    this.highlight.cancel();
  }

  /** Жест завершён — следующий разблокирует кромку. */
  onGestureEnd(): void {
    this.edges.prepareForNextGesture();
    this.allowedEdge = undefined;
    this.touching = false;
    // Лента могла встать ещё под пальцем: события кончились раньше жеста, и
    // напомнить о накопленном больше некому.
    if (this.atRest) this.settleHeldShift();
  }

  /**
   * Позиция элемента в координатах контента.
   *
   * Раскладка элементов начинается с нуля, а в контенте над ними лежит шапка:
   * наружу отдаётся позиция с поправкой на неё — та, что годится для скролла.
   */
  getPositionAtIndex(index: number): number | undefined {
    if (index < 0 || index >= this.items.getCount()) return undefined;

    return this.getContentOrigin() + this.metrics.getPosition(index);
  }

  /** Размер элемента; до измерения — оценка, а не факт. */
  getSizeAtIndex(index: number): number | undefined {
    if (index < 0 || index >= this.items.getCount()) return undefined;

    return this.metrics.getSize(index);
  }

  /**
   * Позиция элемента по его ключу.
   *
   * Ключ переживает вставки и удаления, а индекс — нет: после подгрузки сверху
   * тот же элемент лежит на другом индексе.
   */
  getPositionByKey(key: string): number | undefined {
    const position = this.metrics.getPositionByKey(key);

    return position === undefined
      ? undefined
      : this.getContentOrigin() + position;
  }

  /** Индекс элемента по ключу; undefined — ключа нет в данных. */
  getIndexByKey(key: string): number | undefined {
    return this.metrics.getIndexByKey(key);
  }

  /**
   * Снимок позиции: строка у начальной кромки и её смещение от кромки.
   *
   * Смещение считается в координатах контента — тех же, в которых стартовая
   * позиция по ключу его применит: шапка входит в обе стороны разности и
   * сокращается. Округления нет намеренно: снимок хранится как есть, а на
   * целые точки его переводит доводка — см. `toWholePoints`.
   */
  getScrollAnchor(): IAnchorListScrollAnchor | undefined {
    if (this.range.end < this.range.start) return undefined;

    const index = this.range.start;
    const key = this.items.getKey(index);

    if (key === undefined) return undefined;

    return {
      key,
      offset: this.metrics.getPosition(index) - this.scroll,
      atEnd: this.store.peek("isWithinMaintainScrollAtEndThreshold") ?? false,
    };
  }

  /** Скролл к смещению в координатах контента. */
  scrollToOffset(offset: number, animated = false): void {
    this.screen.onCommand();
    this.cancelLanding();
    this.releaseLanded();

    if (animated) {
      this.glideTo(
        // Путь меряется в пределах контента, а команда уходит как просили: где
        // остановиться за его краем, решает нативный слой.
        () => {
          const max = this.store.peek("maxScroll") ?? 0;

          return Math.min(Math.max(0, offset), max);
        },
        () => this.programmatic.toOffset(offset, true),
      );

      return;
    }

    this.programmatic.toOffset(offset, false);
  }

  /** Скролл к концу контента — вместе с подвалом и распорками. */
  scrollToEnd(animated = false): void {
    this.screen.onCommand();
    this.cancelLanding();
    this.releaseLanded();

    const getMax = () => this.store.peek("maxScroll") ?? 0;
    const maxScroll = getMax();

    if (animated) {
      this.glideTo(getMax, () => this.programmatic.toEnd(true));

      return;
    }

    const indices = this.getLandingIndices(maxScroll);

    if (indices.some(index => !this.isBuffered(index))) {
      this.startLanding({
        resolve: getMax,
        indices,
        go: () => this.programmatic.toEnd(false),
      });
      this.concealLostScreen();
    } else {
      this.programmatic.toEnd(false);
    }
  }

  /**
   * Скролл к элементу по ключу; см. {@link getPositionByKey}.
   *
   * @returns false, если элемента с таким ключом в данных нет.
   */
  scrollToKey(params: {
    key: string;
    animated?: boolean;
    viewPosition?: number;
    viewOffset?: number;
    highlight?: AnchorListHighlight;
  }): boolean {
    const index = this.metrics.getIndexByKey(params.key);

    if (index === undefined) return false;

    this.scrollToIndex({ ...params, index });

    return true;
  }

  /**
   * Скролл к элементу. `viewPosition` — куда прижать элемент во вьюпорте:
   * 0 к началу, 1 к концу, 0.5 по центру.
   *
   * `highlight` — подсветить элемент, когда он окажется в кадре: просьба
   * ждёт события скролла, которое приведёт к нему диапазон, а уже видимый
   * элемент загорается сразу.
   */
  scrollToIndex(params: {
    index: number;
    animated?: boolean;
    viewPosition?: number;
    viewOffset?: number;
    highlight?: AnchorListHighlight;
  }): void {
    const { index, animated = false, viewPosition, viewOffset } = params;

    if (index < 0 || index >= this.items.getCount()) return;

    this.screen.onCommand();

    const key = this.items.getKey(index);
    const offset = this.getIndexScrollOffset(index, viewPosition, viewOffset);
    // Смещение цели — по свежим замерам на момент переезда, а не вызова.
    const resolveTarget = () => {
      const current = key === undefined ? index : this.getIndexByKey(key);

      return current === undefined
        ? undefined
        : this.getIndexScrollOffset(current, viewPosition, viewOffset);
    };

    if (key !== undefined && animated) {
      this.cancelLanding();
      this.releaseLanded();
      this.glideTo(resolveTarget, () => {
        const target = resolveTarget();

        if (target !== undefined) this.programmatic.toOffset(target, true);
      });
    } else {
      const indices = animated ? [] : this.getLandingIndices(offset);

      if (
        key !== undefined &&
        (indices.some(i => !this.isBuffered(i)) ||
          Date.now() < this.lostScreenUntil)
      ) {
        this.releaseLanded();
        this.startLanding({ resolve: resolveTarget, indices, hold: true });
        this.concealLostScreen();
      } else {
        this.scrollToOffset(offset, animated);
      }
    }

    if (key === undefined) return;

    this.highlight.request(key, params.highlight);
    if (this.perf.enabled) {
      this.screen.onJump(key, {
        getPlace: () => {
          const target = resolveTarget();
          const position = this.getPositionByKey(key);
          const limit = Math.max(0, this.contentSize.get() - this.scrollLength);

          return target === undefined || position === undefined
            ? undefined
            : position - Math.min(target, limit);
        },
        isRiding: () =>
          this.landing !== undefined || (this.adapter?.isGliding?.() ?? false),
      });
    }
  }

  /**
   * Анимированный переход одним ходом.
   *
   * Зачем: строки, измеренные по дороге, двигают и цель, и конец контента.
   * Анимация доезжала до прежнего места, почти вставала и ехала второй раз, а
   * накопленный в пути сдвиг отдавался уже после остановки. Поэтому сначала, пока
   * лента стоит, меряется весь путь — видимый, а не пропущенный мгновенным
   * переездом, — и только потом уходит одна команда к уже точному месту.
   *
   * Измеренный путь остаётся смонтированным до покоя: на ходу монтировать нечего.
   */
  private glideTo(resolve: () => number | undefined, go: () => void): void {
    const target = resolve();

    if (target === undefined) return;

    // Новый ход может вести и обратно: его события — уже не запоздавшие.
    this.jumped = undefined;

    const near = this.getNearOffset(target);
    const path = this.getPathIndices(
      near ?? this.scroll + this.getContentOrigin(),
      target,
    );
    const isMeasured = path.every(index => {
      const key = this.items.getKey(index);

      return key === undefined || this.metrics.hasMeasured(key);
    });

    if (near === undefined && isMeasured) {
      go();

      return;
    }

    this.startLanding({
      resolve: () => {
        const current = resolve();

        if (current === undefined || near === undefined) return current;

        // Прежним отступом от цели, а не заново по порогу: после замеров она
        // могла оказаться ближе него, и переезд попал бы сразу в неё.
        return this.getTailOffset(current, Math.sign(target - near));
      },
      indices: path,
      isGlide: near === undefined,
      then: go,
    });
    // После: новая посадка бросает прежний путь.
    this.path = path.flatMap(index => this.items.getKey(index) ?? []);
  }

  /** Строки между двумя смещениями, с запасом отрисовки по краям. */
  private getPathIndices(
    from: number,
    to: number,
    margin = this.props.drawDistance,
  ): number[] {
    const { metrics } = this;
    const origin = this.getContentOrigin();
    const top = Math.min(from, to) - origin - margin;
    const bottom = Math.max(from, to) - origin + this.scrollLength + margin;
    const indices: number[] = [];

    for (
      let index = metrics.findIndexAtOffset(Math.max(0, top));
      index < metrics.getCount() && metrics.getPosition(index) < bottom;
      index++
    ) {
      indices.push(index);
    }

    return indices;
  }

  /**
   * Откуда начинать анимацию к далёкой цели; `undefined` — цель близко.
   *
   * Зачем: анимация через сотни экранов обгоняет любую отрисовку, и весь путь
   * пользователь видит фон списка. Видимой оставляется только последняя часть
   * пути — {@link ANIMATED_TAIL_SCREENS} экрана, — на ней строки успевают
   * рисоваться; остальное проходится мгновенным переездом с предзагрузкой.
   */
  private getNearOffset(target: number): number | undefined {
    const current = this.scroll + this.getContentOrigin();
    const distance = target - current;

    if (
      this.scrollLength <= 0 ||
      Math.abs(distance) <= this.scrollLength * ANIMATED_FAR_SCREENS
    ) {
      return undefined;
    }

    return this.getTailOffset(target, Math.sign(distance));
  }

  /** Точка, с которой цель доезжается анимацией. */
  private getTailOffset(target: number, direction: number): number {
    const tail = this.scrollLength * ANIMATED_TAIL_SCREENS;

    return Math.max(0, target - direction * tail);
  }

  /** Смещение скролла, ставящее элемент в заданное место вьюпорта. */
  private getIndexScrollOffset(
    index: number,
    viewPosition?: number,
    viewOffset?: number,
  ): number {
    return getItemScrollOffset({
      position: this.metrics.getPosition(index),
      size: this.metrics.getSize(index),
      scrollLength: this.scrollLength,
      insetEnd: this.readAlign().inset,
      viewPosition,
      viewOffset,
      origin: this.getContentOrigin(),
    });
  }

  /**
   * Элемент уже в смонтированном диапазоне.
   *
   * По одним границам судить нельзя: запас набирается частями, и строка внутри
   * них могла ещё не получить контейнер.
   */
  private isBuffered(index: number): boolean {
    const key = this.items.getKey(index);

    return (
      index >= this.range.startBuffered &&
      index <= this.range.endBuffered &&
      key !== undefined &&
      this.pool.getContainerByKey(key) !== undefined
    );
  }

  /**
   * Строки, которые будут видны на смещении после перехода.
   *
   * С запасом: границы считаются по оценкам, и после замеров в экран входят
   * соседние строки. Не измеренные заранее, они кадр стояли бы не на своём месте.
   */
  private getLandingIndices(offset: number): number[] {
    return this.getPathIndices(offset, offset, this.props.drawDistance / 2);
  }

  /**
   * Мгновенный переход в два шага: сначала строки цели, потом скролл.
   *
   * Зачем: нативный скролл применяется сразу, а строки на новом месте приходят
   * только после события скролла, прохода в JS, коммита и монтирования — на
   * устройстве это три кадра фоном списка вместо экрана. Здесь строки цели
   * монтируются заранее рядом с видимыми, и скролл уходит, когда они нарисованы
   * и измерены. Смещение пересчитывается по свежим замерам: цель встаёт на
   * место сразу, без доводки на глазах.
   *
   * Ждать бесконечно нельзя: строка может не измериться вовсе. Потолок —
   * {@link LANDING_MAX_FRAMES}; ниже {@link LANDING_MIN_FRAMES} кадров
   * коммит строк ещё не дошёл до экрана, даже если размеры известны заранее.
   */
  private startLanding(target: {
    resolve: () => number | undefined;
    indices: number[];
    hold?: boolean;
    go?: () => void;
    then?: () => void;
    isGlide?: boolean;
  }): void {
    this.cancelLanding();
    this.programmatic.cancel();
    this.landing = { ...target, frames: 0 };
    this.calculateItemsInView();
    this.scheduleLandingFrame();
  }

  private getVisibleKeys(): string[] {
    const keys: string[] = [];

    for (let i = this.range.start; i <= this.range.end; i++) {
      const key = this.items.getKey(i);

      if (key !== undefined) keys.push(key);
    }

    return keys;
  }

  /**
   * Заметить, что от экрана не осталось ни одной строки.
   *
   * Признак живёт пару кадров: переход, о котором просят вместе с подменой, —
   * «открой другое место», и показывать до него нечего. Позже на экране уже
   * новые строки, и прятать их — самому устроить вспышку.
   */
  private watchLostScreen(visible: string[]): void {
    if (
      visible.length === 0 ||
      this.store.peek("readyToRender") !== true ||
      visible.some(key => this.metrics.getIndexByKey(key) !== undefined)
    ) {
      return;
    }

    this.lostScreenUntil = Date.now() + LOST_SCREEN_MS;
  }

  /** Спрятать содержимое до конца перехода, если показывать нечего. */
  private concealLostScreen(): void {
    if (Date.now() >= this.lostScreenUntil) return;

    this.store.set("concealed", true);
  }

  private reveal(): void {
    this.lostScreenUntil = 0;
    if (this.revealFrame !== undefined) cancelAnimationFrame(this.revealFrame);
    this.revealFrame = undefined;
    if (this.store.peek("concealed")) this.store.set("concealed", false);
  }

  /**
   * Показать содержимое, когда прыжок дошёл до экрана.
   *
   * Кадром позже самого прыжка: прилипшие копии считаются на UI-потоке и о
   * новой раскладке узнают следующим кадром. И не раньше, чем применены замеры:
   * показанное тут же переложилось бы на глазах.
   */
  private revealAfterLanding(): void {
    if (!this.store.peek("concealed")) return;

    let left = LANDING_MIN_FRAMES + 1;
    let budget = LANDING_MAX_FRAMES;
    const wait = () => {
      this.revealFrame = requestAnimationFrame(() => {
        budget--;
        if (!this.scheduler.isPending() || budget <= 0) left--;
        if (left > 0) wait();
        else this.reveal();
      });
    };

    wait();
  }

  /**
   * Событие отправлено ещё с прежнего места, до прыжка.
   *
   * Ленту до самого прыжка мог двигать отступ или палец, и последнее его событие
   * приходит уже после. Принятое, оно вернуло бы раскладку назад, а настоящее
   * следом выглядело бы броском на тысячи точек — с лишними сдвигами и запасом.
   */
  private isBeforeJump(offset: number): boolean {
    const { jumped } = this;

    if (jumped === undefined) return false;

    if (Date.now() >= jumped.until) {
      this.jumped = undefined;

      return false;
    }

    // Подтверждение прыжка ожидания не снимает: команда отступа, отправленная до
    // него, доходит и после — лента на кадр возвращается, пока её не поправят.
    return Math.abs(offset - jumped.from) < Math.abs(offset - jumped.to);
  }

  /**
   * Перенести раскладку на место прыжка вместе с командой.
   *
   * Событие скролла придёт кадром позже, а замеры новых строк — раньше него.
   * Останься раскладка на старом месте, опорой для них стала бы строка оттуда, и
   * цель уехала бы на чужую разницу. Заодно запас вокруг цели начинает
   * набираться на кадр раньше.
   */
  private landAt(offset: number): void {
    const max = this.store.peek("maxScroll") ?? 0;
    const landed = Math.min(Math.max(0, offset), max);

    // Видимые строки держатся до события: команда и новая раскладка доходят до
    // экрана в разных кадрах, и отбери у них контейнеры сейчас — в кадре между
    // ними на прежнем экране были бы дыры.
    if (this.landing) {
      const leaving: number[] = [];

      for (let i = this.range.start; i <= this.range.end; i++) leaving.push(i);
      this.landing.indices = [...this.landing.indices, ...leaving];
    }

    this.jumped = {
      from: this.nativeOffset,
      to: landed,
      until: Date.now() + JUMP_EVENT_MS,
    };
    this.scroll = landed - this.getContentOrigin();
    this.nativeOffset = landed;
    this.scrollDirection = 0;
    this.velocity.reset();
    this.atRest = false;
    this.scheduleIdleVelocity();
    this.calculateItemsInView();
    // Событие о прыжке придёт позже замеров новых строк, а они спрашивают, у
    // конца ли лента. С прежним ответом прилипание увозило её обратно вниз.
    this.checkThresholds();
  }

  private scheduleLandingFrame(): void {
    const landing = this.landing;

    if (!landing) return;

    landing.frame = requestAnimationFrame(() => {
      if (this.landing !== landing) return;

      landing.frame = undefined;
      landing.frames++;

      if (landing.landed) {
        // Продолжение — после того, как мгновенный переезд дошёл до экрана. Без
        // переезда хватает кадра: нативный слой узнаёт о замерах следующим.
        const wait = landing.isGlide ? 1 : LANDING_MIN_FRAMES;

        if (landing.frames < landing.landed + wait) {
          this.scheduleLandingFrame();

          return;
        }
        this.landing = undefined;
        landing.then?.();

        return;
      }

      const unmeasured = landing.indices.some(i => {
        const key = this.items.getKey(i);

        return (
          key !== undefined && this.metrics.getSizeByKey(key) === undefined
        );
      });

      if (
        landing.frames < (landing.isGlide ? 1 : LANDING_MIN_FRAMES) ||
        (unmeasured && landing.frames < LANDING_MAX_FRAMES)
      ) {
        this.scheduleLandingFrame();

        return;
      }

      // Накопленные замеры — до прыжка: опора под них снята на старом месте.
      this.scheduler.flush();

      const offset = landing.resolve();

      if (offset === undefined) {
        this.cancelLanding();

        return;
      }

      if (landing.isGlide) {
        // Замеры применены, а нативный слой узнает о них следующим кадром: ехать
        // к концу раньше — ехать к прежнему концу.
        landing.landed = landing.frames;
        this.scheduleLandingFrame();

        return;
      }

      // Строки цели остаются в запросах до события переезда: снять их раньше
      // значит размонтировать то, на что скролл вот-вот приедет.
      if (landing.go) landing.go();
      else this.programmatic.toOffset(offset, false);
      this.landAt(offset);
      this.revealAfterLanding();

      if (landing.hold) this.holdLanded();

      if (landing.then) {
        landing.landed = landing.frames;
        this.scheduleLandingFrame();
      }
    });
  }

  /**
   * Компенсировать ли замер строки выше видимых.
   *
   * По пропу — всегда. Без него — коротким окном после мгновенного перехода:
   * строки над целью монтируются уже после переезда, и их оценки расходятся с
   * замерами. Без компенсации строка, к которой перешли, уезжает на разницу у
   * всех на глазах — на устройстве это сотни точек через пару кадров после
   * прыжка. Переход — явная просьба показать эту строку, а не место в
   * контенте. Жест закрывает окно: дальше движением командует пользователь.
   */
  private shouldCompensateSize(): boolean {
    return (
      this.props.maintainVisibleContentPositionSize ||
      Date.now() < this.landedUntil
    );
  }

  /**
   * Открыть окно удержания строки, к которой перешли.
   *
   * Сигнал нужен компоненту: компенсацию выполняет нативный `ScrollView`, а
   * без пропа удержания она у него выключена — ядро посчитало бы сдвиг, а на
   * экране не сдвинулось бы ничего.
   */
  private holdLanded(): void {
    this.releaseLanded();
    this.landedLimit = Date.now() + LANDED_HOLD_LIMIT_MS;
    this.store.set("holdPosition", true);
    this.extendLanded(LANDED_HOLD_MS);
  }

  /**
   * Продлить окно удержания, пока над целью доезжают замеры.
   *
   * Строки запаса монтируются не сразу: сначала проход держит только видимое,
   * полный запас возвращается, когда скролл встал, — и их замеры приходят
   * позже первого окна. Каждый замер продлевает окно, но не дальше
   * {@link LANDED_HOLD_LIMIT_MS} от переезда.
   */
  private extendLanded(ms: number): void {
    const until = Math.min(Date.now() + ms, this.landedLimit);

    if (until <= this.landedUntil) return;

    this.landedUntil = until;
    if (this.landedTimer !== undefined) clearTimeout(this.landedTimer);
    this.landedTimer = setTimeout(
      () => this.releaseLanded(),
      until - Date.now(),
    );
  }

  /** Закрыть окно удержания: жест, новая команда или истёкшее время. */
  private releaseLanded(): void {
    if (this.landedTimer !== undefined) clearTimeout(this.landedTimer);
    this.landedTimer = undefined;
    this.landedUntil = 0;
    this.landedLimit = 0;
    if (this.store.peek("holdPosition")) this.store.set("holdPosition", false);
  }

  /** Забыть отложенный переход; строки цели уходят со следующим проходом. */
  private cancelLanding(): void {
    this.path = [];
    if (!this.landing) return;

    this.reveal();
    if (this.landing.frame !== undefined) {
      cancelAnimationFrame(this.landing.frame);
    }
    this.landing = undefined;
  }

  /**
   * Подсветить строку без перехода; см. {@link ItemHighlight}.
   *
   * @returns false, если ключа нет в данных.
   */
  highlightKey(key: string, options?: IAnchorListHighlightOptions): boolean {
    return this.highlight.request(key, options ?? true);
  }

  /** Погасить подсветку и забыть ожидающую. */
  clearHighlight(): void {
    this.highlight.clear();
  }

  /**
   * Подсветка стартовой позиции — после показа списка.
   *
   * Раньше нельзя: пока список скрыт, подсветка сгорела бы невидимой. Сама
   * просьба ждёт события скролла, которое приведёт диапазон к цели.
   */
  private highlightInitialTarget(): void {
    const target = this.props.initialScroll;

    if (target?.type !== "key" && target?.type !== "index") return;
    if (!target.highlight) return;

    const key =
      target.type === "key" ? target.key : this.items.getKey(target.index);

    if (key !== undefined) this.highlight.request(key, target.highlight);
  }

  /**
   * Результат измерения ячейки.
   *
   * Измерение, которое ничего не двигает, отсеивается заранее: якорь снимается
   * до применения первого размера, и без этой проверки он остался бы снятым без
   * пересчёта, который его вернёт.
   *
   * Ключ приходит вместе с высотой и от привязки контейнера не зависит: она
   * измерена на содержимом, отрисованном именно для этого ключа. Событие
   * доставляется в JS асинхронно и вполне может застать контейнер уже под
   * другим элементом — отбрасывать такое измерение нельзя, иначе элемент
   * навсегда останется с оценочным размером, а соседи наползут друг на друга.
   *
   * Пока новые строки ждут замера, это ещё вставка, а не изменение размера: до
   * него они места не занимают, и лента сдвигается только сейчас. Поэтому
   * компенсировать ли, решает проп данных. Реши проп размеров — и без него
   * вставка уводила бы ленту на свою высоту, а без пропа данных, наоборот,
   * удерживалась бы вопреки просьбе.
   */
  setItemSize(key: string, size: number): void {
    if (!this.metrics.willResize(key, size)) return;

    if (this.perf.enabled) {
      const index = this.metrics.getIndexByKey(key);

      this.perf.count("measureApplied");
      this.perf.sample(
        "resizePx",
        index === undefined ? 0 : Math.abs(size - this.metrics.getSize(index)),
      );
    }

    // Скорость снимается до применения замера: после него контент уже вырос, и
    // тот же вопрос отвечал бы уже про другое состояние списка.
    // Порог скорости — про бросок пальцем: там якорь уже не тот, на который
    // смотрел пользователь. На своём переезде смотреть есть на что, и
    // пропускать компенсацию не за чем.
    // Вставки порог не касается: пропущенная, она уводит ленту на всю свою
    // высоту, а не на поправку к оценке.
    const inserting = this.metrics.hasPending();
    const compensated = inserting
      ? this.props.maintainVisibleContentPositionData
      : this.shouldCompensateSize();
    const tooFast =
      !inserting &&
      !this.programmatic.isActive() &&
      isPastCompensationSpeed(this.velocity.get(), this.scrollLength);

    // Пока список скрыт, абсолютная начальная доводка сама учтёт новый размер.
    if (Date.now() < this.landedUntil) this.extendLanded(LANDED_EXTEND_MS);

    if (compensated && !this.initialScroll.isActive()) {
      if (tooFast) {
        this.perf.count("mvcpSkippedFast");
      } else {
        this.mvcp.capture("размер", this.isGrowingAtEnd(key));
      }
    }

    if (layoutDebug.enabled) {
      const index = this.metrics.getIndexByKey(key);
      const before =
        index === undefined ? undefined : this.metrics.getSize(index);

      // Замер, совпавший с оценкой, ничего не двигает: печатать нечего.
      if (before !== size) {
        logLayoutMeasure({
          index: index ?? key,
          from: before,
          to: size,
          delta: before === undefined ? undefined : signed(size - before),
          velocity: this.velocity.get(),
          compensated: compensated && !tooFast,
        });
      }
    }

    if (tooFast) {
      logMvcpSkip({
        velocity: this.velocity.get(),
        limit: getCompensationSpeedLimit(this.scrollLength),
        key,
      });
    }

    // Печатается и после показа: замер, пришедший туда, — это и есть перекладка
    // на глазах у пользователя, ради которой канал чаще всего и включают.
    if (initialDebug.enabled) {
      const index = this.metrics.getIndexByKey(key);

      logInitialMeasure({
        index: index ?? key,
        from: index === undefined ? undefined : this.metrics.getSize(index),
        to: size,
        // Замер после показа списка — это и есть перекладка на глазах.
        revealed: !this.initialScroll.isActive(),
      });
    }

    const resizes = this.isResizeAnimated(key);

    if (resizes) {
      const index = this.metrics.getIndexByKey(key)!;

      this.resize.capture(key, size - this.metrics.getSize(index));
    }

    this.atEndBeforeMeasure ??=
      this.store.peek("isWithinMaintainScrollAtEndThreshold") ?? false;
    this.metrics.setMeasuredSize(key, size);
    this.layoutRevision++;

    this.scheduler.schedule();
    if (resizes) this.scheduler.flushAfterCommit();
  }

  /**
   * Показывать ли смену размера плавно.
   *
   * Только у строки на экране, чей прежний размер был измерен: уточнение оценки
   * — не движение. И не посреди перехода: там место каждой строки решает он.
   */
  private isResizeAnimated(key: string): boolean {
    const index = this.metrics.getIndexByKey(key);

    if (
      index === undefined ||
      !(this.metrics.hasMeasured(key) || this.isInsertedBetween(index)) ||
      !this.canAnimateLayout()
    ) {
      return false;
    }

    const top = this.metrics.getPosition(index);

    return (
      top < this.scroll + this.scrollLength &&
      top + this.metrics.getSize(index) > this.scroll
    );
  }

  /** Показывать ли смену раскладки плавно: не посреди перехода и не при повороте. */
  private canAnimateLayout(): boolean {
    return (
      !!this.props.resizeDuration &&
      this.store.peek("readyToRender") === true &&
      this.landing === undefined &&
      Date.now() >= this.landedUntil &&
      Date.now() >= this.reflowUntil
    );
  }

  /**
   * Новая строка встаёт между видимыми.
   *
   * Соседи раздвигаются под неё, как под выросшую. Пришедшей сверху или снизу
   * это не касается: у той своё движение — удержание позиции или доезд к концу.
   */
  private isInsertedBetween(index: number): boolean {
    if (index <= this.range.start) return false;

    for (let i = index + 1; i <= this.range.end; i++) {
      const key = this.items.getKey(i);

      if (key !== undefined && !this.metrics.isPending(key)) return true;
    }

    return false;
  }

  /**
   * Прижатие короткого контента к концу — вместе с раскладкой.
   *
   * Одним коммитом с позициями строк: UI-поток узнаёт о новой высоте кадром
   * позже, и низ короткого чата на этот кадр падал бы на высоту вставки.
   *
   * Сколько слой уже сдвинут UI-потоком — ход клавиатуры, — вычитается, а сам
   * этот сдвиг не меняется. Поправь раскладка обе половины, они дошли бы до экрана
   * в разных кадрах, и низ на кадр улетал бы.
   */
  private publishAlign(): void {
    const { store } = this;

    if (!this.props.alignItemsAtEnd || this.scrollLength <= 0) return;

    const height =
      this.getLayerSize() +
      this.getHeaderEnd() +
      (store.peek("footerSize") ?? 0) +
      (store.peek("anchoredEndSpaceSize") ?? 0);
    const { inset, motion } = this.readAlign();
    const size = Math.max(0, this.scrollLength - height - inset) - motion;

    // Высота прежняя — и половина та же, с точностью до сложения дробных.
    if (Math.abs(size - (store.peek("alignSize") ?? 0)) < MIN_ALIGN_CHANGE) {
      return;
    }

    store.set("alignSize", size);
  }

  /**
   * Меняется строка, уже стоявшая в ленте, а лента стоит у конца.
   *
   * Тогда держать надо низ: правка сообщения раздвигает ленту вверх. Удержание
   * по верхней строке толкнуло бы всё под правкой вниз, а прилипание к концу
   * тут же повезло бы обратно. Новой строки это не касается — её приезд и есть
   * то движение, которое пользователь должен увидеть.
   *
   * Держать нечего, пока рост поглощает распорка {@link AnchoredEndSpace}: конец
   * ленты от него не сдвигается, и сдвиг увёл бы вверх строку, поднятую к кромке.
   * И когда лента едет за растущей строкой сама.
   */
  private isGrowingAtEnd(key: string): boolean {
    return (
      this.props.maintainScrollAtEnd &&
      this.props.maintainScrollAtEndGrowth === "hold" &&
      (this.store.peek("anchoredEndSpaceSize") ?? 0) <= 0 &&
      !this.isLeavingEnd() &&
      (this.metrics.hasMeasured(key) ||
        this.isInsertedBetween(this.metrics.getIndexByKey(key) ?? 0)) &&
      (this.store.peek("isWithinMaintainScrollAtEndThreshold") ?? false)
    );
  }

  /**
   * Диапазон отрисовки и привязка контейнеров.
   *
   * Публичный: удержание позиции вызывает его дважды за проход, а компоненты —
   * после того, как список смонтирован.
   */
  calculateItemsInView(): void {
    this.store.batch(() => this.calculateItemsInViewNow());
    if (this.perf.enabled) this.screen.onLayout();
  }

  /** Один проход расчёта внутри общей атомарной публикации сигналов. */
  private calculateItemsInViewNow(): void {
    const startedAt = this.perf.enabled ? perfNow() : 0;

    if (this.items.getCount() === 0) {
      this.range = { ...EMPTY_RANGE };
      this.heldShift = 0;
      this.binder.releaseAll();
      this.store.set("totalSize", 0);
      this.publishVisibleRange();
      this.publishGeometry();

      return;
    }

    this.range = computeVisibleRange({
      metrics: this.metrics,
      scroll: this.scroll,
      scrollLength: this.scrollLength,
      drawDistance: this.props.drawDistance,
      // Запас по ходу движения: на броске одного буфера не хватает.
      velocity: this.velocity.get(),
      visibleFirst: this.visibleFirst,
    });

    if (layoutDebug.enabled) this.reportRange();

    if (this.perf.enabled || layoutDebug.enabled)
      this.reportBlankSpace("before");

    this.bindContainers();

    if (this.perf.enabled || layoutDebug.enabled)
      this.reportBlankSpace("after");
    this.store.set("totalSize", this.getLayerSize());
    // Тем же снимком, что и высота строк: порознь конец ленты на кадр уезжал бы
    // на высоту прироста и возвращался.
    this.endSpace.update();
    this.contentSize.onPublished(this.getOwnSize());
    this.store.set("heldShift", this.heldShift);
    this.publishVisibleRange();
    this.publishGeometry();
    if (this.atRest) this.publishSnapOffsets();
    // По итогу прохода: только теперь известно, доехала ли цель до кадра.
    this.highlight.check();

    if (this.viewability.hasPairs()) {
      this.viewability.update({
        scroll: this.scroll,
        scrollLength: this.scrollLength,
        startBuffered: this.range.startBuffered,
        endBuffered: this.range.endBuffered,
      });
    }

    if (this.perf.enabled) this.reportLayoutPass(startedAt);
  }

  /** Снятие таймеров и подписок при размонтировании списка. */
  dispose(): void {
    if (this.frameReset !== undefined) {
      cancelAnimationFrame(this.frameReset);
      this.frameReset = undefined;
    }
    if (this.deferredPass !== undefined) {
      cancelAnimationFrame(this.deferredPass);
      this.deferredPass = undefined;
    }
    if (this.fillPass !== undefined) {
      cancelAnimationFrame(this.fillPass);
      this.fillPass = undefined;
    }
    if (this.idleTimer !== undefined) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
    if (this.settleTimer !== undefined) clearTimeout(this.settleTimer);
    this.viewability.dispose();
    this.mvcp.reset();
    this.maintainAtEnd.dispose();
    this.readiness.dispose();
    this.initialScroll.dispose();
    this.programmatic.dispose();
    this.cancelLanding();
    this.reveal();
    this.releaseLanded();
    this.highlight.dispose();
    this.resize.dispose();
    this.screen.reset();
  }

  /**
   * Смещение начала элементов в координатах контента.
   *
   * Раскладка элементов начинается с нуля, а в контенте над ними лежат отступ
   * контейнера и шапка. Величина нужна везде, где позиция элемента
   * превращается в `contentOffset`.
   *
   * Принятый раскладкой сдвиг входит сюда же: позиции в метриках уже новые, а
   * нативное смещение ещё прежнее, и разница между ними — ровно он.
   */
  private getContentOrigin(): number {
    return this.getHeaderEnd() - this.heldShift;
  }

  /** Конец шапки в координатах контента. */
  private getHeaderEnd(): number {
    return this.store.peek("contentOrigin") ?? 0;
  }

  /**
   * Узел компенсации отрисован React, но до нативного слоя ещё не дошёл.
   *
   * Сдвиг, запрошенный сейчас, попал бы в ту же нативную транзакцию: узел сразу
   * встал бы на сдвинутое место, и сдвига никто бы не заметил. Список, которому
   * историю подгружают с самого открытия, показывал бы вставленное сверху, а
   * увиденное уезжало бы со следующей вставкой. До {@link onAnchorMounted} сдвиг
   * держит раскладка.
   */
  onAnchorCommitted = (): void => {
    this.isAnchorMounted = false;
  };

  /** Узел смонтирован: дальше сдвиги видит нативный слой. */
  onAnchorMounted = (): void => {
    this.isAnchorMounted = true;
    if (!this.isMoving()) this.releaseHeldShift();
  };

  /** Лента едет: под пальцем, по инерции или только что ехала. */
  private isMoving(): boolean {
    return this.touching || !this.atRest;
  }

  /**
   * Принять компенсацию раскладкой, а не скроллом.
   *
   * Зачем: сдвинуть `contentOffset` посреди жеста можно, но у жеста и инерции
   * своя модель движения, и на своём такте UIKit иногда ставит смещение по
   * прежней. Лента на кадр прыгает на величину сдвига и обратно — на чате с
   * неизмеренной историей это десятки точек по нескольку раз за бросок.
   *
   * Поэтому в движении видимые строки и смещение не трогаются вовсе:
   * раздвигаются строки выше экрана. Накопленное отдаётся нативному слою одним
   * сдвигом, когда лента встала, — см. {@link releaseHeldShift}.
   *
   * Попутно это и дешевле: на замер строки над экраном перестают переезжать
   * все контейнеры ниже неё.
   */
  private absorbShift(applied: number): boolean {
    if (!this.canHoldShift(this.heldShift + applied)) return false;

    this.heldShift += applied;
    this.layoutRevision++;
    // В движении о накопленном напомнит покой, а здесь лента уже стоит.
    if (!this.isMoving()) this.settleHeldShift();

    return true;
  }

  /**
   * Можно ли держать такой сдвиг дальше.
   *
   * У начала контента нельзя: строки, ушедшие выше нативного нуля, прокруткой
   * не достать, а при сдвиге в другую сторону там осталась бы пустота.
   */
  private canHoldShift(shift: number): boolean {
    const { props } = this;

    if (!(
      props.maintainVisibleContentPositionData ||
      props.maintainVisibleContentPositionSize
    )) {
      return false;
    }
    if (!this.isAnchorMounted) return true;
    if (!(this.isMoving() || this.adapter?.isGliding?.())) return false;

    const approach = Math.max(0, -this.velocity.get()) * HELD_HEADROOM_MS;

    return (
      this.nativeOffset >
      Math.max(this.scrollLength * HELD_HEADROOM_SCREENS, approach) +
        Math.max(0, -shift)
    );
  }

  /** Отдать накопленный сдвиг нативному слою. */
  private releaseHeldShift(): void {
    const shift = this.heldShift;

    if (shift === 0) return;

    logMvcpRelease({
      shift: signed(shift),
      offset: this.nativeOffset,
      velocity: this.velocity.get(),
      moving: this.isMoving(),
    });
    // Отданный сдвиг вверх укорачивает контент, и у конца нативный слой сам
    // зажимает смещение по новой длине. Эту часть просить нельзя: он применит её
    // второй раз, и лента встанет, не доехав до конца.
    const max = (this.store.peek("maxScroll") ?? 0) + shift;
    const live = this.adapter?.getOffset?.() ?? this.nativeOffset;
    const clamped = Math.min(0, Math.max(shift, max - live));
    const applied = shift - clamped;

    this.heldShift = 0;
    this.layoutRevision++;
    this.store.batch(() => {
      if (applied !== 0) this.mvcp.release(applied, this.scroll - applied);
      this.calculateItemsInView();
    });
  }

  /**
   * Лента, похоже, встала: отдать накопленное, если она и правда стоит.
   *
   * Тишины событий мало: в JS они уходят шагами, и на медленном хвосте инерции
   * пауза между ними длиннее ожидания. Поэтому живое смещение сверяется с
   * прошлой проверкой.
   */
  private settleHeldShift(): void {
    if (this.settleTimer !== undefined) clearTimeout(this.settleTimer);
    this.settleTimer = undefined;

    if (this.heldShift === 0 || this.touching || !this.isAnchorMounted) return;

    const live = this.adapter?.getOffset?.();

    // Пока смещение ставит ход, отдавать ему наперерез нельзя: одна из команд
    // затёрла бы другую.
    const isSteady = !this.adapter?.isGliding?.();

    if (isSteady && (live === this.settleOffset || live === undefined)) {
      this.settleOffset = undefined;
      this.releaseHeldShift();

      return;
    }

    this.settleOffset = live;
    this.settleTimer = setTimeout(() => this.settleHeldShift(), HELD_SETTLE_MS);
  }

  /**
   * Геометрия контента наружу.
   *
   * `maxScroll` считается здесь, а не у читателя: граница зависит и от высоты
   * контента, и от вьюпорта, и посчитать её самому значит повторить ту же
   * формулу — и разойтись с той, по которой список сам себя ограничивает.
   */
  private publishGeometry({ isAlignKept = false } = {}): void {
    if (!isAlignKept) this.publishAlign();

    const contentSize = this.contentSize.get();

    this.store.set("contentSize", contentSize);
    this.store.set("maxScroll", Math.max(0, contentSize - this.scrollLength));
  }

  /**
   * Точки снапа наружу.
   *
   * Только пока список стоит и в начале жеста: на броске замеры идут каждый
   * кадр, а нативный слой читает точки, лишь когда палец отпускает экран, —
   * публиковать их в полёте значило бы перерисовывать ScrollView впустую.
   */
  private publishSnapOffsets(): void {
    const snap = this.props.snap;

    if (!snap) {
      this.snapInputs = undefined;
      if (this.store.peek("snapOffsets") !== undefined) {
        this.store.set("snapOffsets", undefined);
      }

      return;
    }

    const maxScroll = this.store.peek("maxScroll") ?? 0;
    const insetEnd = this.readAlign().inset;
    const inputs = [
      this.layoutRevision,
      this.scrollLength,
      insetEnd,
      this.getContentOrigin(),
      maxScroll,
      this.props.data,
      snap.to,
      snap.align,
      snap.offset,
    ];
    const previous = this.snapInputs;

    if (previous && inputs.every((value, index) => value === previous[index]))
      return;

    this.snapInputs = inputs;

    const offsets = computeSnapOffsets({
      metrics: this.metrics,
      indices: this.resolveSnapIndices(snap.to),
      contentOrigin: this.getContentOrigin(),
      scrollLength: this.scrollLength,
      insetEnd,
      maxScroll,
      align: snap.align,
      offset: snap.offset,
    });

    if (!haveSameSnapOffsets(offsets, this.store.peek("snapOffsets"))) {
      this.store.set("snapOffsets", offsets);
    }
  }

  /** Строки-точки снапа по возрастанию; undefined — каждая строка. */
  private resolveSnapIndices(
    to: NonNullable<IAnchorListRuntimeProps<TItem>["snap"]>["to"],
  ): number[] | undefined {
    if (to === "item") return undefined;
    if (typeof to !== "function") return [...to].sort((a, b) => a - b);

    const indices: number[] = [];

    this.props.data.forEach((item, index) => {
      if (to(item, index)) indices.push(index);
    });

    return indices;
  }

  /** Границы видимого диапазона наружу; -1 — ни один элемент не в кадре. */
  private publishVisibleRange(): void {
    const isEmpty = this.range.end < this.range.start;

    this.store.set("firstVisibleIndex", isEmpty ? -1 : this.range.start);
    this.store.set("lastVisibleIndex", isEmpty ? -1 : this.range.end);
  }

  private edgeOptions() {
    return {
      store: this.store,
      startThreshold: this.props.startReachedThreshold,
      endThreshold: this.props.endReachedThreshold,
      maintainScrollAtEndThreshold: this.props.maintainScrollAtEndThreshold,
      onStartReached: this.props.onStartReached,
      onEndReached: this.props.onEndReached,
    };
  }

  private maintainOptions() {
    return {
      store: this.store,
      adapter: () => this.adapter,
      enabled: this.props.maintainScrollAtEnd,
      animated: this.props.maintainScrollAtEndAnimated,
      isTakenAway: () => this.isTakenAway(),
      isLayoutPending: () =>
        this.scheduler.isPending() ||
        this.metrics.getPendingIndices().length > 0,
    };
  }

  /** Применение накопленных изменений раскладки одним проходом. */
  private flushLayout(): void {
    const startedAt = this.perf.enabled ? perfNow() : 0;
    // До применения замеров: выросшая строка уводит список от конца так же, как
    // добавленная, — см. {@link MaintainScrollAtEnd.run}.
    const wasAtEnd =
      this.atEndBeforeMeasure ??
      this.store.peek("isWithinMaintainScrollAtEndThreshold") ??
      false;

    this.atEndBeforeMeasure = undefined;
    this.lastFlushAt = Date.now();

    const heldEnd = this.mvcp.isHoldingEnd();

    this.metrics.clearPending();

    // Поправки плавного изменения размера обязаны уйти в дерево одним снимком с
    // позициями: порознь они — скачок туда и обратно.
    this.store.batch(() => {
      // По снятому якорю, а не по пропу: какой из них решает, было
      // известно лишь до замера — ждущих строк здесь уже нет. И на броске замер
      // якорь не снимает, и проходить через компенсацию не за чем — это стоило бы
      // двух привязок вместо одной ради сдвига, которого не было.
      const clamped = this.measureClamp(() => {
        if (this.mvcp.isArmed()) {
          this.restoreVisiblePosition("размер");
          this.mergeUncommitted();
        } else {
          this.catchUpLiveScroll();
          this.calculateItemsInView();
        }
      });

      this.resize.apply(clamped);
    });

    // Замер контента, пришедший посреди этого пересчёта, — теперь, когда сумма
    // элементов и кадр снова сходятся: другого может и не прийти.
    if (this.contentSize.applyDeferred()) this.publishGeometry();

    this.checkThresholds();
    this.initialScroll.apply();
    this.readiness.reveal();

    if (this.didLayout && !this.initialScroll.isActive()) {
      this.followEnd(wasAtEnd, heldEnd);
    }

    if (this.perf.enabled) {
      this.perf.count("flush");
      this.perf.sample("flushMs", perfNow() - startedAt);
    }
  }

  /**
   * Разложить строки и узнать, сколько смещения сдвинет сам нативный слой.
   *
   * Он зажимает его, когда контент стал короче. Плавному переходу эту часть
   * нужно знать: в собственный сдвиг списка она не входит.
   */
  private measureClamp(layout: () => void): number {
    const { store } = this;
    const isArmed = this.mvcp.isArmed();
    const offset = this.scroll + this.getContentOrigin();
    const adjust = store.peek("scrollAdjust") ?? 0;

    layout();

    const next = this.scroll + this.getContentOrigin();

    return isArmed
      ? next - offset - ((store.peek("scrollAdjust") ?? 0) - adjust)
      : Math.min(0, (store.peek("maxScroll") ?? 0) - next);
  }

  /**
   * Пересчитать сдвиг, если данные и замеры уйдут одним коммитом.
   *
   * После смены данных список рассчитывал, что смещение зажмёт нативный слой:
   * контент стал короче. Но в том же коммите выросла другая строка — для
   * нативного слоя контент короче не становился, и зажимать ему нечего. Без
   * поправки под последним сообщением оставалась дыра.
   */
  private mergeUncommitted(): void {
    const { uncommitted, store } = this;

    if (uncommitted === undefined || this.clampsEachCommit) return;

    const adjust = store.peek("scrollAdjust") ?? 0;
    const native =
      Math.min(uncommitted.offset, store.peek("maxScroll") ?? Infinity) +
      adjust -
      uncommitted.adjust;
    const missing = this.scroll + this.getContentOrigin() - native;

    if (Math.abs(missing) < 1) return;

    this.mvcp.release(missing, this.scroll - missing);
  }

  /**
   * Удержание видимой позиции после изменения раскладки.
   *
   * Сдвиг выполняет нативный ScrollView — он делает это в той же
   * mount-транзакции, что и перестановку контейнеров, поэтому промежуточного
   * кадра не возникает. Здесь только приводится внутреннее представление о
   * смещении, чтобы диапазон отрисовки не отставал до прихода события скролла.
   *
   * Вызов обязан идти в том же синхронном проходе, что и запись позиций: React
   * сведёт все сигналы в один рендер, а нативный слой — в одну транзакцию.
   * Разнести их по кадрам — значит увидеть прыжок.
   *
   * Раскладка считается дважды, и оба прохода обязательны. Первый нужен ради
   * привязки контейнеров: она уточняет размеры новых элементов по высоте тех,
   * чьё место они заняли, — а от размеров зависит, на сколько уехал якорь.
   * Посчитать сдвиг раньше значит посчитать его по устаревшим позициям.
   *
   * Идёт первый проход по предсказанному смещению: иначе он промахнулся бы
   * диапазоном ровно на величину будущего сдвига и перепривязал бы контейнеры
   * впустую. Предсказание расходится с итогом лишь на то, что уточнит сам этот
   * проход, — на единицы пикселей.
   */
  private restoreVisiblePosition(reason: string): void {
    this.store.batch(() => {
      const scroll = this.scroll;
      const held = this.heldShift;
      const shift = this.mvcp.peekShift();
      const predicted = scroll + shift;
      // Кому достанется сдвиг — раскладке или скроллу, — решено уже здесь:
      // строки обязаны разложиться сразу с ним, иначе понадобился бы второй
      // проход.
      const applied = this.mvcp.peekApplied();
      const predictedHeld =
        applied !== 0 && this.canHoldShift(held + applied)
          ? held + applied
          : held;

      this.restoring = true;
      this.heldShift = predictedHeld;
      this.scroll = predicted;
      this.calculateItemsInView();

      // Сдвиг считается от настоящего смещения, а не от предсказанного.
      this.heldShift = held;
      this.scroll = scroll;
      this.scroll = this.mvcp.restore(reason);

      if (this.perf.enabled) {
        this.perf.count("mvcpRestore");
        this.perf.sample("mvcpShiftPx", Math.abs(this.scroll - scroll));
      }

      // Второй проход нужен, только если сдвиг разошёлся с предсказанным. Чаще
      // всего он совпадает — измерение ниже якоря его не двигает вовсе, — и
      // повторный проход слово в слово повторил бы уже опубликованную раскладку.
      //
      // Считается отдельно: это самый дорогой из проходов — полная привязка
      // всего буферизованного набора вторым разом за один flush, — и по общим
      // числам он не отделяется от проходов, вызванных событиями скролла.
      if (this.scroll !== predicted || this.heldShift !== predictedHeld) {
        this.perf.count("mvcpSecondPass");
        this.calculateItemsInView();
      }

      this.restoring = false;
    });
  }

  private checkThresholds(): void {
    // Кромки считаются в координатах контента и по его полной высоте: только
    // так «до конца ноль» означает низ последнего кадра, а не низ последней
    // строки — под ней ещё лежат подвал и распорки.
    const context: IEdgeCheckContext = {
      scroll: this.getScroll(),
      scrollLength: this.scrollLength,
      contentSize: this.contentSize.get(),
      dataLength: this.props.data.length,
      contentInsetEnd: this.store.peek("anchoredEndSpaceSize") ?? 0,
      skipCallbacks:
        this.programmatic.isActive() ||
        this.maintainAtEnd.isActive() ||
        this.mvcp.isSettling() ||
        this.initialScroll.isActive(),
    };

    this.edges.check(context, this.allowedEdge);
  }

  /** Привязка контейнеров к элементам диапазона и раскладка их позиций. */
  private bindContainers(): void {
    const viewportTop = this.scroll;
    const viewportEnd = viewportTop + this.scrollLength;
    // Подрезка снимается заранее: на броске строка попадает в кадр раньше, чем
    // до неё дойдёт пересчёт, и обрезанное содержимое успевает мелькнуть.
    //
    // Пока список стоит, въезжать в кадр нечему, и запас работает против: между
    // тем, как React отрисовал строку новой высотой, и тем, как список узнал её
    // замером, проходит кадр — и в этом кадре разница вылезает за границы
    // строки поверх видимых. Строке, отведённое место которой уже не совпадает
    // с нарисованным, границы нужны именно тогда, когда её никто не двигает.
    const clipMargin = this.atRest ? 0 : this.props.drawDistance / 2;
    const stickyStartedAt = this.perf.enabled ? perfNow() : 0;
    const pinned = this.stickyPublisher.resolve(this.scroll, this.scrollLength);

    if (this.perf.enabled && this.props.sticky?.length) {
      this.perf.sample("stickyMs", perfNow() - stickyStartedAt);
      if (pinned.length > 0) this.perf.count("stickyPinned");
    }

    const pending = this.metrics.getPendingIndices();
    const kept = this.resize.getKeptIndices();

    for (const key of this.path) {
      const index = this.metrics.getIndexByKey(key);

      if (index !== undefined) kept.push(index);
    }

    const landing =
      kept.length > 0
        ? [...(this.landing?.indices ?? NO_INDICES), ...kept]
        : (this.landing?.indices ?? NO_INDICES);
    const cached = this.requestCache;
    const canReuseRequests =
      cached !== undefined &&
      cached.start === this.range.startBuffered &&
      cached.end === this.range.endBuffered &&
      cached.revision === this.requestRevision &&
      this.haveSameIndices(cached.pinned, pinned) &&
      this.haveSameIndices(cached.pending, pending) &&
      this.haveSameIndices(cached.landing, landing);
    const requests = canReuseRequests
      ? cached.requests
      : collectContainerRequests({
          startBuffered: this.range.startBuffered,
          endBuffered: this.range.endBuffered,
          pinned,
          pending,
          landing,
          getKey: index => this.items.getKey(index),
          getType: index => this.items.getType(index),
          getStickyEdge: index => this.sticky.getEdgeOf(index),
        });

    if (!canReuseRequests) {
      this.requestCache = {
        start: this.range.startBuffered,
        end: this.range.endBuffered,
        pinned: [...pinned],
        pending: [...pending],
        landing: [...landing],
        revision: this.requestRevision,
        requests,
      };
    }

    if (this.perf.enabled) {
      this.perf.count("bind");
      if (canReuseRequests) this.perf.count("bindCached");
    }

    // Места в дереве считаются за вычетом сдвига. Сменился он — строки надо
    // переложить, даже если сами они не менялись: по прежней версии раскладки
    // привязка сочла бы их уже стоящими на месте.
    if (this.boundHeldShift !== this.heldShift) {
      this.boundHeldShift = this.heldShift;
      this.layoutRevision++;
    }

    const limited = this.limitRequests(requests, pending, landing);

    if (limited !== requests) this.scheduleFillPass();

    const { changed } = this.binder.bind({
      requests: limited,
      revision: this.layoutRevision,
      clipTop: viewportTop - clipMargin,
      clipEnd: viewportEnd + clipMargin,
    });

    let rows = 0;

    for (const { key, previousKey } of changed) {
      if (previousKey !== key) rows++;
    }
    this.budget.onBind(rows);
  }

  /**
   * Строки, которые раскладываются этим проходом; остальные ждут следующего.
   *
   * До первого показа предела нет: список скрыт, пустоты в нём никто не видит,
   * а доводке стартовой позиции нужен весь диапазон сразу.
   */
  private limitRequests(
    requests: IContainerRequest[],
    pending: number[],
    landing: number[],
  ): IContainerRequest[] {
    if (this.store.peek("readyToRender") !== true) return requests;

    return limitNewRequests({
      requests,
      ...this.range,
      direction: this.scrollDirection,
      limit: this.budget.getLimit(),
      isBound: key => this.pool.getContainerByKey(key) !== undefined,
      isRequired: ({ index, stickyEdge }) =>
        stickyEdge !== null ||
        pending.includes(index) ||
        landing.includes(index),
    });
  }

  /**
   * Добрать отложенный запас на следующем кадре.
   *
   * Отдельно от прохода по скроллу: тот пропускается, если кадр уже
   * пересчитан, — а когда список встал, другого прохода может и не быть, и
   * запас так и остался бы неполным.
   */
  private scheduleFillPass(): void {
    if (this.fillPass !== undefined) return;

    this.fillPass = requestAnimationFrame(() => {
      this.fillPass = undefined;

      // Замеры применяются в этом же кадре общим проходом: он и доберёт запас,
      // а проход раньше него показал бы новые размеры без компенсации.
      if (this.scheduler.isPending()) return;

      this.perf.count("passFill");
      this.catchUpLiveScroll();
      this.runScrollPass();
    });
  }

  /**
   * Подтянуть смещение раскладки к живому смещению UI-потока.
   *
   * Зачем нужно: проходы, которые не идут от события скролла, — отложенный и
   * применение замеров, — выполняются кадром позже, а на загруженном JS через
   * десятки миллисекунд. На броске скролл за это время уезжает на несколько
   * экранов, и проход по смещению последнего события перепривязал бы
   * контейнеры туда, где пользователя уже нет.
   *
   * Только вперёд по ходу движения — как и в основном проходе: живое смещение
   * позади текущего означает, что устарело как раз оно.
   */
  private catchUpLiveScroll(): void {
    const live = this.adapter?.getOffset?.();

    if (
      live !== undefined &&
      Math.sign(live - this.getScroll()) === this.scrollDirection
    ) {
      this.scroll = live - this.getContentOrigin();
    }
  }

  /** Пересчёт раскладки по текущему смещению. */
  private runScrollPass(): void {
    this.calculateItemsInView();
  }

  /** Отметить проход по событию в этом кадре; сброс — на границе кадра. */
  private markPassInFrame(): void {
    this.passedInFrame = true;

    if (this.frameReset !== undefined) return;

    this.frameReset = requestAnimationFrame(() => {
      this.frameReset = undefined;
      this.passedInFrame = false;
    });
  }

  /**
   * Слить события кадра в один проход.
   *
   * Смещение берётся не из отложившего события, а живое: к моменту кадра оно
   * успевает уехать, и считать по старому — снова делать работу мимо экрана.
   */
  private deferPass(): void {
    if (this.deferredPass !== undefined) return;

    this.deferredPass = requestAnimationFrame(() => {
      this.deferredPass = undefined;

      // Замеры уже ждут полноценного layout-pass. Выполни сейчас scroll-pass —
      // он увидит новые метрики раньше MVCP и опубликует один кадр с новыми
      // позициями, но старой компенсацией. Layout-pass следом вернёт экран на
      // место, а эта пара commit-ов и выглядит как рывок при движении вверх.
      // Если замеры уже применены в этом кадре, повторять тоже нечего: они
      // посчитаны по живому смещению.
      if (
        this.scheduler.isPending() ||
        shouldDeferScrollPass(Date.now() - this.lastFlushAt)
      ) {
        this.perf.count("passMerged");

        return;
      }

      const startedAt = this.perf.enabled ? perfNow() : 0;

      this.catchUpLiveScroll();
      this.runScrollPass();
      this.checkThresholds();
      this.perf.sample("scrollMs", perfNow() - startedAt);
    });
  }

  /**
   * Годится ли строка в опору удержания позиции.
   *
   * Прилипающие строки не годятся. Их ключ адресует группу — день переписки,
   * заголовок раздела, — а не место в списке: подгрузка того же дня сверху
   * оставляет разделитель тем же элементом, но уводит его выше подгруженной
   * пачки. Удержание, опершись на него, честно оставит на месте разделитель — и
   * увезёт сообщение, на которое смотрит пользователь, ровно на высоту той
   * части пачки, что легла между ними.
   */
  private canAnchorAt(index: number): boolean {
    if (this.sticky.getEdgeOf(index) !== null) return false;

    return this.props.shouldRestorePosition?.(index) ?? true;
  }

  /**
   * Ход смещения по событиям — для диагностики.
   *
   * Величины снимаются здесь, а не в канале: живое нативное смещение стоит
   * вызова в нативный слой, и при выключенной диагностике его быть не должно.
   *
   * Рывок ищется сравнением с прошлой дельтой, а не с порогом в пикселях: на
   * медленном чтении рывком будет и десяток точек, а на броске полсотни —
   * норма. Выпавшей из ряда считается дельта, втрое разошедшаяся с предыдущей.
   */
  private reportScrollEvent(
    offset: number,
    previousEvent: number | undefined,
    ownMove: boolean,
  ): void {
    const native = this.adapter?.getOffset?.();
    const delta = offset - (previousEvent ?? offset);
    const velocity = this.velocity.get();
    const usual = this.usualEventDelta;

    logScrollEvent({
      offset,
      delta: signed(delta),
      velocity,
      native,
      lag: native === undefined ? undefined : Math.abs(native - offset),
      own: ownMove,
    });

    // У первого события дельта нулевая по построению: предыдущего смещения
    // нет. Ни рывком его считать, ни складывать в обычный ход нельзя — иначе
    // первое же настоящее движение окажется втрое больше нуля.
    if (previousEvent === undefined) return;

    // Обычного хода ещё нет — список стоял, и первое движение из покоя рывком
    // не является: сравнивать его не с чем.
    const jumped =
      usual !== undefined && Math.abs(delta) > usual * JUMP_RATIO + JUMP_MIN_PX;

    if (jumped) {
      logScrollJump({
        offset,
        delta: signed(delta),
        usual,
        velocity,
        own: ownMove,
      });
    }

    this.usualEventDelta =
      usual === undefined
        ? Math.abs(delta)
        : usual * (1 - JUMP_SMOOTHING) + Math.abs(delta) * JUMP_SMOOTHING;
  }

  /**
   * Диапазон отрисовки — для диагностики.
   *
   * Печатается после расчёта: смонтировано ровно то, что попало в
   * буферизованные границы, и по ним видно, была ли строка отрисована вообще.
   */
  private reportRange(): void {
    logLayoutRange({
      visible: `${this.range.start}..${this.range.end}`,
      buffered: `${this.range.startBuffered}..${this.range.endBuffered}`,
      scroll: this.scroll,
      velocity: this.velocity.get(),
      lookahead: getRangeLookahead(
        this.velocity.get(),
        this.scrollLength,
        this.visibleFirst,
      ),
      count: this.range.endBuffered - this.range.startBuffered + 1,
    });
  }

  /** Замер одного прохода раскладки. */
  private reportLayoutPass(startedAt: number): void {
    this.perf.count("rangeCalc");
    this.perf.sample("rangeMs", perfNow() - startedAt);
    this.perf.sample(
      "windowItems",
      Math.max(0, this.range.end - this.range.start + 1),
    );
    this.perf.sample("containers", this.pool.getCount());
  }

  /**
   * Незакрытая часть вьюпорта на текущий момент.
   *
   * Снимается до привязки контейнеров, и в этом весь смысл: после неё строки
   * уже привязаны к тому месту, где скролл находится сейчас, и пустоты не видно
   * по построению. На экране же нарисовано то, что закоммичено прошлым
   * проходом, — вот его и нужно сравнивать с тем, куда скролл уже уехал.
   */
  private reportBlankSpace(stage: "before" | "after"): void {
    // Во время компенсации смещение UI-потока ещё не сдвинуто: пустота,
    // посчитанная по нему, была бы выдумкой.
    if (this.restoring) return;

    // Скрытый список пуст по построению: до первого показа в кадре нет ничего,
    // и считать это незакрытым вьюпортом значит объявлять дырой каждое
    // открытие — и в логе, и в счётчиках замера.
    if (this.store.peek("readyToRender") !== true) return;

    const blank = this.measureBlankSpace();

    if (blank <= MIN_BLANK_PX) return;

    logLayoutBlank({
      stage: stage === "before" ? "до" : "после",
      px: blank,
      scroll: this.getScroll(),
      buffered: `${this.range.startBuffered}..${this.range.endBuffered}`,
    });

    if (stage === "before") {
      this.perf.count("blankFrames");
      this.perf.sample("blankPx", blank);

      return;
    }

    // Осталось непокрытым даже после привязки: строк на это место у списка нет
    // вовсе. Всё остальное — задержка коммита, а не расчёта.
    this.perf.count("blankAfterBind");
    this.perf.sample("blankAfterPx", blank);
  }

  /**
   * Часть вьюпорта, не закрытая привязанными и измеренными элементами, px.
   *
   * Считается от смещения UI-потока, а не от того, что сейчас обрабатывает JS:
   * пустота видна там, куда скролл уже уехал, а не там, где его догоняет
   * пересчёт. Элементы, ждущие измерения, не считаются закрывшими вьюпорт —
   * на экране они пока оценочной высоты.
   */
  private measureBlankSpace(): number {
    const scroll =
      (this.adapter?.getOffset?.() ?? this.getScroll()) -
      this.getContentOrigin();
    const top = Math.max(0, scroll);
    const bottom = Math.min(
      scroll + this.scrollLength,
      this.metrics.getTotalSize(),
    );
    const expected = bottom - top;

    if (expected <= 0) return 0;

    let covered = 0;

    for (
      let index = this.range.startBuffered;
      index <= this.range.endBuffered;
      index++
    ) {
      const key = this.items.getKey(index);

      if (key === undefined || this.metrics.isPending(key)) continue;
      if (this.pool.getContainerByKey(key) === undefined) continue;

      // Зазор перед строкой закрыт ею же: это пустота по замыслу, а не дыра
      // от опоздавшего контейнера.
      const start =
        this.metrics.getPosition(index) - this.metrics.getGap(index);
      const end = this.metrics.getPosition(index) + this.metrics.getSize(index);

      covered += Math.max(0, Math.min(end, bottom) - Math.max(start, top));
    }

    return Math.max(0, expected - covered);
  }

  private haveSameIndices(first: number[], second: number[]): boolean {
    return (
      first.length === second.length &&
      first.every((value, index) => value === second[index])
    );
  }
}
