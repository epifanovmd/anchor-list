import type { IListPerfRecorder } from "../../perf";
import { listPerf, perfNow } from "../../perf";

/**
 * Пакетирование пересчёта раскладки.
 *
 * Зачем нужно: при первом наполнении списка измерения ячеек приходят десятками
 * подряд, каждое отдельным событием. Пересчёт на каждое из них стоил бы стольких
 * же полных проходов по раскладке.
 *
 * Какую проблему решает: изменения копятся до конца кадра и применяются одним
 * проходом. Заодно это даёт удержанию позиции единую базу: якорь снимается до
 * первого изменения пачки, а восстанавливается после последнего.
 */
export class LayoutScheduler {
  private readonly run: () => void;
  private readonly perf: IListPerfRecorder;
  private pending = false;
  private frame: number | undefined;

  constructor(run: () => void, perf: IListPerfRecorder = listPerf) {
    this.run = run;
    this.perf = perf;
  }

  /** Идёт ожидание конца кадра. */
  isPending(): boolean {
    return this.pending;
  }

  /** Запросить пересчёт; повторные запросы в том же кадре ничего не стоят. */
  schedule(): void {
    if (this.pending) return;

    this.pending = true;

    const scheduledAt = this.perf.enabled ? perfNow() : 0;

    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      // Задержка до кадра — прямая мера занятости JS-потока: пока он занят,
      // измеренные высоты не применяются, и на экране остаются оценочные.
      this.perf.sample("flushDelayMs", perfNow() - scheduledAt);
      this.pending = false;
      this.run();
    });
  }

  /**
   * Применить накопленное, как только кончится текущий коммит.
   *
   * Микрозадача ещё успевает до отрисовки: строка, выросшая в этом коммите,
   * не покажется новой высотой поверх соседей, пока раскладка о ней не знает.
   */
  flushAfterCommit(): void {
    queueMicrotask(() => this.flush());
  }

  /**
   * Применить накопленное сейчас, не дожидаясь кадра.
   *
   * Нужно тому, кто собрался публиковать раскладку раньше: замеры в ней уже
   * учтены, а компенсация — ещё нет.
   *
   * @returns false, если применять нечего.
   */
  flush(): boolean {
    if (!this.pending) return false;

    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.pending = false;
    this.run();

    return true;
  }
}
