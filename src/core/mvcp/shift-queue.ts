/**
 * Сколько ждём подтверждения сдвига, если событий не приходит, мс.
 *
 * Пересчёт диапазона уходит в JS шагами по несколько пикселей, поэтому сдвиг
 * меньше шага не порождает ни одного события. Без страховки ожидание висело бы
 * до следующего скролла, а вместе с ним — блокировка порогов кромок.
 */
const CONFIRM_TIMEOUT_MS = 250;
/** Допуск нативного округления contentOffset у границы кандидатов, px. */
const CANDIDATE_EPSILON = 1;

/**
 * Во сколько раз ожидаемый сдвиг должен превышать ход пальца, чтобы событие
 * за пределами коридора считалось отправленным до него.
 */
const PENDING_DOMINANCE = 8;

/**
 * Очередь применённых, но ещё не подтверждённых сдвигов.
 *
 * Зачем нужна: между записью распорки и правкой `contentOffset` проходит
 * mount-транзакция, и события скролла, отправленные до неё, несут прежнее
 * смещение. Принять такое — значит откатить только что сделанный сдвиг и на
 * следующем проходе сделать его снова: на экране это дрожание и мигание ячеек
 * на кромках.
 *
 * Какую проблему решает: сдвигов подряд бывает несколько — вставка двигает по
 * оценочным размерам, а следующий кадр уточняет их измерением, — и нативный
 * слой применяет их по одному. Очередь сопоставляет каждое событие с ближайшей
 * из возможных промежуточных позиций и подтверждает сдвиги по очереди.
 */
export class ShiftQueue {
  /** Величины сдвигов в порядке применения. */
  private queue: number[] = [];
  /** Смещение до первого неподтверждённого сдвига. */
  private base = 0;
  private timeout: ReturnType<typeof setTimeout> | undefined;
  /** Подтверждено с прошлого {@link takeConfirmed}. */
  private confirmed = 0;

  /**
   * Сколько своего сдвига принесли события с прошлого вопроса.
   *
   * Смещение события складывается из движения пользователя и сдвига, который
   * сделал сам список. Без этой поправки подгрузка истории выглядела бы броском
   * на тысячи точек за кадр.
   */
  takeConfirmed(): number {
    const { confirmed } = this;

    this.confirmed = 0;

    return confirmed;
  }

  /** Идёт компенсация: пороги кромок в это время проверять нельзя. */
  isSettling(): boolean {
    return this.queue.length > 0;
  }

  /**
   * Поставить сдвиг в очередь.
   *
   * @param scroll смещение, от которого этот сдвиг отсчитывается. Для первого
   * сдвига в очереди оно и становится базой отсчёта.
   */
  push(applied: number, scroll: number): void {
    if (this.queue.length === 0) this.base = scroll;

    this.queue.push(applied);

    if (this.timeout) clearTimeout(this.timeout);

    this.timeout = setTimeout(() => {
      this.timeout = undefined;

      if (this.queue.length === 0) return;

      this.queue = [];
    }, CONFIRM_TIMEOUT_MS);
  }

  /**
   * Событие скролла отправлено до применения сдвига.
   *
   * Событие относится к ближайшей из возможных промежуточных позиций — от
   * прежнего смещения до полностью применённого. Всё, что до неё, считается
   * подтверждённым. Смещение вне коридора кандидатов — уже живой жест: ждать,
   * пока палец пройдёт всю величину компенсации, нельзя.
   *
   * @returns true, если событие нужно отбросить.
   */
  isStale(offset: number): boolean {
    if (this.queue.length === 0) return false;

    let candidate = this.base;
    let bestDistance = Math.abs(offset - candidate);
    let confirmed = 0;
    let minCandidate = candidate;
    let maxCandidate = candidate;

    for (let index = 0; index < this.queue.length; index++) {
      candidate += this.queue[index]!;
      minCandidate = Math.min(minCandidate, candidate);
      maxCandidate = Math.max(maxCandidate, candidate);

      const distance = Math.abs(offset - candidate);

      if (distance >= bestDistance) continue;

      bestDistance = distance;
      confirmed = index + 1;
    }

    // Нативная компенсация может поставить offset только в одну из позиций
    // между базой и применёнными сдвигами. Выход из этого коридора — движение
    // пользователя, даже если палец прошёл меньше самой компенсации.
    if (
      offset < minCandidate - CANDIDATE_EPSILON ||
      offset > maxCandidate + CANDIDATE_EPSILON
    ) {
      const pending = this.sum(confirmed, this.queue.length);

      // У самого прежнего места, а сдвиг впереди в разы больше: жест шёл своим
      // ходом, и до нативного слоя сдвиг ещё не дошёл. Принять такое событие —
      // откатить раскладку на всю подгруженную страницу.
      if (Math.abs(pending) > bestDistance * PENDING_DOMINANCE) return true;

      this.confirmed += this.sum(0, confirmed);
      this.clear();
      this.base = offset;

      return false;
    }

    this.confirmed += this.sum(0, confirmed);

    for (let index = 0; index < confirmed; index++) {
      this.base += this.queue[index]!;
    }

    this.queue = this.queue.slice(confirmed);

    if (this.queue.length === 0) {
      this.clear();

      return false;
    }

    return true;
  }

  private sum(from: number, to: number): number {
    let total = 0;

    for (let index = from; index < to; index++) total += this.queue[index]!;

    return total;
  }

  /** Снять ожидания и таймер; применённые сдвиги при этом не отменяются. */
  clear(): void {
    this.queue = [];

    if (this.timeout) clearTimeout(this.timeout);

    this.timeout = undefined;
  }
}
