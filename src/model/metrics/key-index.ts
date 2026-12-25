/**
 * Правка данных одним куском: с `start` ушло `removed` строк, пришло `added`.
 *
 * Дозагрузка, вставка, удаление и обновление строки — всё это один кусок; до и
 * после него строки прежние.
 */
export interface IListDataChange {
  start: number;
  removed: number;
  added: number;
}

/**
 * Соответствие «ключ ↔ индекс» и типы элементов.
 *
 * Зачем нужен: всё остальное в списке адресуется ключом, а не индексом.
 * Размеры, привязки контейнеров и якоря удержания позиции обязаны пережить
 * вставку, удаление и перестановку данных — при смене индексов ключ остаётся
 * прежним, поэтому именно он и служит адресом.
 *
 * Какую проблему решает: даёт обратное преобразование «ключ → индекс» за
 * константу и подсказывает, с какого места поехала раскладка, — пересчитывать
 * префиксные суммы с нуля на каждое обновление данных слишком дорого.
 */
export class KeyIndex {
  private keys: string[] = [];
  private types: string[] = [];
  /** Индекс по ключу, сдвинутый на {@link base}. */
  private readonly indexByKey = new Map<string, number>();
  /**
   * Сдвиг, с которым индексы лежат в `Map`.
   *
   * Зачем: вставка сверху меняет индекс у каждой строки списка, и переписывать
   * ради неё весь `Map` — самая дорогая часть подгрузки истории. Со сдвигом
   * переписывается та сторона от вставки, что короче, а другой достаточно
   * сменить одно число.
   */
  private base = 0;

  /**
   * Привязка к новым данным.
   *
   * @param change чем новые данные отличаются от прежних; без него адресация
   * собирается заново.
   * @returns индекс, с которого порядок ключей разошёлся со старым: до него
   * позиции остались прежними и пересчёт им не нужен.
   */
  setItems(keys: string[], types: string[], change?: IListDataChange): number {
    const previous = this.keys;

    this.types = types;

    if (change && this.applyChange(keys, change)) return change.start;

    const divergedAt = this.findDivergence(keys);

    // Прежние ключи нужны до этой строки: по ним ищется расхождение.
    if (previous !== keys) this.keys = keys;
    this.rebuild();

    return divergedAt;
  }

  /** Собрать адресацию заново по всем ключам. */
  private rebuild(): void {
    this.indexByKey.clear();
    this.base = 0;

    for (let index = 0; index < this.keys.length; index++) {
      this.indexByKey.set(this.keys[index]!, index);
    }
  }

  /**
   * Применить правку на месте.
   *
   * Повторяющиеся ключи сюда не годятся: удаление одного из двух стёрло бы
   * адрес второго. Число адресов тогда расходится с числом строк, и адресация
   * собирается заново.
   *
   * @returns false, если правку на месте применить нельзя.
   */
  private applyChange(
    keys: string[],
    { start, removed, added }: IListDataChange,
  ): boolean {
    const map = this.indexByKey;
    const previous = this.keys;

    if (map.size !== previous.length) return false;

    const shift = added - removed;
    const tail = keys.length - start - added;

    for (let index = start; index < start + removed; index++) {
      map.delete(previous[index]!);
    }

    let from = start;
    let to = start + added;

    if (shift !== 0) {
      if (start <= tail) {
        this.base -= shift;
        from = 0;
      } else {
        to = keys.length;
      }
    }

    for (let index = from; index < to; index++) {
      map.set(keys[index]!, index + this.base);
    }

    this.keys = keys;
    if (map.size !== keys.length) this.rebuild();

    return true;
  }

  /**
   * Первый индекс, где новый порядок ключей расходится со старым.
   *
   * Совпадающий префикс — обычный случай: подгрузка снизу, правка одного
   * сообщения, дописанный хвост. Всё, что выше точки расхождения, сохраняет
   * свои позиции.
   */
  private findDivergence(next: string[]): number {
    const min = Math.min(this.keys.length, next.length);

    for (let index = 0; index < min; index++) {
      if (this.keys[index] !== next[index]) return index;
    }

    return min;
  }

  /** Ключ элемента; undefined — индекс вне данных. */
  getKey(index: number): string | undefined {
    return this.keys[index];
  }

  /** Тип элемента; у элемента без `getItemType` — пустая строка. */
  getType(index: number): string {
    return this.types[index] ?? "";
  }

  /** Индекс элемента; undefined — ключа нет в данных. */
  getIndexByKey(key: string): number | undefined {
    const stored = this.indexByKey.get(key);

    return stored === undefined ? undefined : stored - this.base;
  }

  /** Сколько элементов в данных. */
  getCount(): number {
    return this.keys.length;
  }
}
