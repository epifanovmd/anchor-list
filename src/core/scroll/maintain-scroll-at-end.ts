import { logScrollAtEnd } from "../../debug";
import type { ListStore } from "../../model";
import type { ScrollAdapterRef } from "./scroll-adapter";

/** Сколько ждать завершения анимированного прилипания, мс. */
const ANIMATED_SETTLE_MS = 500;

/**
 * Насколько смещение может измениться само по себе, px.
 *
 * Отличает «пользователь увёл список» от округлений раскладки: палец за кадр
 * сдвигает список на единицы пикселей, а рост контента снизу смещение не меняет
 * вовсе.
 */
const USER_MOVE_EPSILON = 1;

/**
 * Сколько кадров ждать, пока применится раскладка новых строк.
 *
 * Обычно хватает одного: замер приходит вместе с коммитом. Предел нужен на
 * случай строки, которая не измерится вовсе.
 */
const MAX_LAYOUT_WAIT_FRAMES = 5;

/** Настройки автоприлипания к концу списка. */
export interface IMaintainScrollAtEndOptions {
  store: ListStore;
  adapter: ScrollAdapterRef;
  /** Прилипание выключено, пока проп не задан. */
  enabled: boolean;
  animated: boolean;
  /**
   * Новые строки ещё не измерены или замеры не применены.
   *
   * Конец контента в это время — не тот: доезд к нему стал бы первым из двух
   * движений.
   */
  isLayoutPending?: () => boolean;
  /**
   * Смещение, каким оно станет, когда нативный слой применит уже запрошенные
   * сдвиги; без него сдвигов не бывает.
   */
  getExpectedOffset?: () => number;
}

/**
 * Прилипание к концу списка при добавлении контента.
 *
 * Зачем нужно: в переписке новое сообщение обязано оказаться на экране само,
 * без скролла руками.
 *
 * Какие проблемы решает:
 * - скролл откладывается на следующий кадр: к этому моменту новый контент уже
 *   разложен, и конец списка посчитан по фактическим размерам, а не по оценкам;
 * - на этом кадре условие перепроверяется — если пользователь успел отвести
 *   список от конца, прилипание отменяется, чтобы не выдёргивать ленту у него
 *   из-под пальца;
 * - запросы одного кадра сливаются: пачка сообщений не должна давать пачку
 *   конкурирующих скроллов;
 * - сообщение посреди доезда перенацеливает его на новый конец. Дождись доезд
 *   своего завершения — в оживлённом чате лента всё время стояла бы позади.
 */
export class MaintainScrollAtEnd {
  private options: IMaintainScrollAtEndOptions;

  private phase: "idle" | "pending" | "active" = "idle";
  /** Доезд уже шёл: смещение менял он сам, и по нему жест не узнать. */
  private following = false;
  private layoutWaits = 0;
  /** Смещение на момент запроса — по нему видно, тронул ли список пользователь. */
  private offsetAtRequest = 0;
  /** Сдвиг самого списка, который к запросу ещё не применён. */
  private ownShift = 0;
  private insetAtRequest = 0;
  private scheduledFrame: number | undefined;
  private settleTimeout: ReturnType<typeof setTimeout> | undefined;

  constructor(options: IMaintainScrollAtEndOptions) {
    this.options = options;
  }

  /** Новые настройки: список пересоздаёт их на каждом рендере. */
  setOptions(options: IMaintainScrollAtEndOptions): void {
    this.options = options;
  }

  /** Идёт программное прилипание — пороги кромок в это время не проверяются. */
  isActive(): boolean {
    return this.phase !== "idle";
  }

  /** Лента прямо сейчас едет к концу; запрос, ещё ждущий кадра, не в счёт. */
  isTravelling(): boolean {
    return this.phase === "active" || this.following;
  }

  /**
   * Пользователь взял список в руки — прилипание отменяется.
   *
   * Зачем отдельный сигнал: пока идёт анимированная доводка, смещение двигает
   * она сама, и по нему жест не отличить. А выдёргивать ленту из-под пальца
   * нельзя ни при каких обстоятельствах.
   */
  cancel(): void {
    this.phase = "idle";
    this.following = false;
    this.clearScheduled();
  }

  /**
   * Запросить прилипание.
   *
   * @param atEnd был ли список у конца **до** изменения, из-за которого вызван.
   *   Читать флаг здесь нельзя: добавленная снизу строка сама уводит список от
   *   конца, и флаг, снятый после неё, отвечает уже на другой вопрос — «у конца
   *   ли мы теперь», а не «был ли пользователь там, когда контент вырос».
   *   Строка выше порога гасила бы ровно то прилипание, ради которого её и
   *   добавили.
   * @returns true, если прилипание будет выполнено.
   */
  run(
    atEnd = this.options.store.peek("isWithinMaintainScrollAtEndThreshold") ??
      false,
  ): boolean {
    const { enabled } = this.options;

    // Доезд ещё идёт — значит, пользователь у конца, хотя расстояние до него
    // сейчас и больше порога.
    if (!enabled || !(atEnd || this.phase !== "idle")) return false;

    if (this.phase !== "pending") {
      this.following = this.phase === "active";
      this.phase = "pending";
      this.layoutWaits = 0;
      this.offsetAtRequest = this.options.adapter()?.getOffset?.() ?? 0;
      this.ownShift =
        (this.options.getExpectedOffset?.() ?? this.offsetAtRequest) -
        this.offsetAtRequest;
      this.insetAtRequest = this.options.adapter()?.getInsetEnd?.() ?? 0;
      if (this.options.animated) this.options.adapter()?.holdEnd?.();
      this.clearScheduled();
      this.schedule();
    }

    logScrollAtEnd({
      phase: "запрошено",
      wasAtEnd: atEnd,
      offset: this.offsetAtRequest,
      drift: undefined,
      queued: this.following,
    });

    return true;
  }

  private schedule(): void {
    this.scheduledFrame = requestAnimationFrame(() => {
      this.scheduledFrame = undefined;
      this.commit();
    });
  }

  private commit(): void {
    const { adapter, animated, isLayoutPending } = this.options;

    if (isLayoutPending?.() && this.layoutWaits < MAX_LAYOUT_WAIT_FRAMES) {
      this.layoutWaits++;
      this.schedule();

      return;
    }

    const offset = adapter()?.getOffset?.() ?? this.offsetAtRequest;
    const drift = offset - this.offsetAtRequest;

    // За кадр пользователь мог увести список от конца — прилипание отменяется.
    // Сравнивается именно смещение, а не флаг «у конца»: тот к этому моменту
    // уже погашен самой добавленной строкой, и по нему «пользователь ушёл» и
    // «внизу добавилось» неразличимы. Смещение же меняет только пользователь —
    // или прошлый доезд, и тогда о жесте скажет {@link cancel}.
    // Свой сдвиг тоже меняет смещение: сколько его успело примениться за кадр,
    // неизвестно, поэтому годится всё от нуля до него целиком.
    // Отступ — тоже: поле ввода схлопывается вместе с отправкой и везёт ленту.
    const insetShift =
      (adapter()?.getInsetEnd?.() ?? this.insetAtRequest) - this.insetAtRequest;
    const isMoved =
      drift <
        Math.min(0, this.ownShift) +
          Math.min(0, insetShift) -
          USER_MOVE_EPSILON ||
      drift >
        Math.max(0, this.ownShift) +
          Math.max(0, insetShift) +
          USER_MOVE_EPSILON;

    if (!this.following && isMoved) {
      logScrollAtEnd({
        phase: "отменено",
        wasAtEnd: true,
        offset,
        drift,
        queued: false,
      });
      this.phase = "idle";

      return;
    }

    logScrollAtEnd({
      phase: "выполнено",
      wasAtEnd: true,
      offset,
      drift,
      queued: this.following,
    });
    this.following = false;
    adapter()?.scrollToEnd(animated);

    if (!animated) {
      this.phase = "idle";

      return;
    }

    this.phase = "active";
    this.settleTimeout = setTimeout(() => {
      this.settleTimeout = undefined;
      this.phase = "idle";
    }, ANIMATED_SETTLE_MS);
  }

  /** Снять отложенные переходы при размонтировании списка. */
  dispose(): void {
    this.cancel();
  }

  private clearScheduled(): void {
    if (this.scheduledFrame !== undefined) {
      cancelAnimationFrame(this.scheduledFrame);
      this.scheduledFrame = undefined;
    }
    if (this.settleTimeout !== undefined) {
      clearTimeout(this.settleTimeout);
      this.settleTimeout = undefined;
    }
  }
}
