/**
 * Потолок распределения, мс.
 *
 * Всё, что дольше, попадает в последнюю корзину: отличать кадр в 300 мс от
 * кадра в 500 мс незачем — оба означают остановившийся список. Худший кадр при
 * этом не теряется: длительности последней корзины складываются отдельно.
 */
const LIMIT_MS = 250;

/**
 * Кадр длиннее стольких периодов экрана — просадка.
 *
 * В периодах, а не в миллисекундах: на 120 Гц пропущенный кадр длится 17 мс, и
 * порог, подобранный под 60 Гц, его не замечал.
 */
const LONG_FRAME_PERIODS = 1.5;

/** Частоты, с которыми экраны бывают; измеренная приводится к ближайшей. */
const REFRESH_RATES = [60, 90, 120, 144] as const;

/** Период, пока о частоте экрана ничего не известно. */
export const DEFAULT_REFRESH_MS = 1000 / 60;

/** По стольким ровным кадрам частоту уже можно назвать. */
const MIN_FRAMES_FOR_REFRESH = 10;
/** Кадр длиннее — уже не период экрана, а занятый поток, мс. */
const SLOWEST_PERIOD_MS = 18;

/** Распределение длительностей кадров по миллисекунде. */
export interface IFrameHistogram {
  /** Сколько кадров длилось столько миллисекунд; последняя — «и дольше». */
  bins: number[];
  /** Суммарная длительность кадров последней корзины. */
  overflowMs: number;
}

/** Статистика кадров одного потока. */
export interface IFrameStats {
  frames: number;
  /** Кадры дольше полутора периодов экрана: видимый рывок. */
  longFrames: number;
  /**
   * Сколько обновлений экрана прошло без нового кадра.
   *
   * Одно число вместо «сколько» и «насколько долгих»: кадр в 100 мс — это не
   * один плохой кадр, а одиннадцать пропущенных на 120 Гц.
   */
  droppedFrames: number;
  /** Период экрана, от которого посчитаны оба числа выше. */
  refreshMs: number;
  worstMs: number;
  /**
   * Половина кадров уложилась в это время.
   *
   * Медиана отвечает на вопрос «как список идёт обычно» — среднее на неё не
   * годится: одна остановка в полсекунды поднимает его так, что ровный участок
   * становится неотличим от рваного.
   */
  medianMs: number;
  /**
   * Девяносто пять процентов кадров уложились в это время.
   *
   * Здесь живёт рывок: единичный худший кадр бывает и от чужой работы в
   * приложении, а вот выросший p95 — это уже сам список.
   */
  p95Ms: number;
}

/** Пустое распределение. */
export const createFrameHistogram = (): IFrameHistogram => ({
  bins: new Array<number>(LIMIT_MS + 1).fill(0),
  overflowMs: 0,
});

/** Учесть кадр. Worklet: UI-поток копит своё распределение тем же кодом. */
export const addFrame = (
  { bins, overflowMs }: IFrameHistogram,
  deltaMs: number,
): IFrameHistogram => {
  "worklet";

  const last = bins.length - 1;
  const bin = Math.min(Math.max(0, Math.round(deltaMs)), last);

  bins[bin] = (bins[bin] ?? 0) + 1;

  return { bins, overflowMs: bin === last ? overflowMs + deltaMs : overflowMs };
};

const combine = (
  first: IFrameHistogram,
  second: IFrameHistogram,
  sign: 1 | -1,
): IFrameHistogram => ({
  bins: first.bins.map((count, bin) => count + sign * (second.bins[bin] ?? 0)),
  overflowMs: first.overflowMs + sign * second.overflowMs,
});

/** Кадры обоих распределений вместе. */
export const mergeFrames = (
  first: IFrameHistogram,
  second: IFrameHistogram,
): IFrameHistogram => combine(first, second, 1);

/** Кадры, пришедшие с прошлого снимка. */
export const subtractFrames = (
  current: IFrameHistogram,
  previous: IFrameHistogram,
): IFrameHistogram => combine(current, previous, -1);

const countFrames = ({ bins }: IFrameHistogram): number =>
  bins.reduce((sum, count) => sum + count, 0);

/** Квантиль: первая корзина, накрывшая нужную долю кадров. */
const getPercentile = ({ bins }: IFrameHistogram, target: number): number => {
  let seen = 0;

  for (let ms = 0; ms < bins.length; ms++) {
    seen += bins[ms]!;

    if (seen >= target) return ms;
  }

  return LIMIT_MS;
};

/**
 * Период экрана по самой частой длительности; `undefined` — ровных кадров мало.
 *
 * По самой частой, а не по самой короткой: за опоздавшим кадром следующий
 * приходит раньше срока, и по нему экран выглядел бы быстрее, чем он есть.
 */
export const estimateRefreshMs = ({
  bins,
}: IFrameHistogram): number | undefined => {
  let best = 0;
  let mostFrames = 0;

  for (let ms = 1; ms <= SLOWEST_PERIOD_MS; ms++) {
    // Период дробный: кадры ложатся в соседние корзины.
    const frames = bins[ms - 1]! + bins[ms]! + bins[ms + 1]!;

    if (frames > mostFrames) {
      mostFrames = frames;
      best =
        ((ms - 1) * bins[ms - 1]! + ms * bins[ms]! + (ms + 1) * bins[ms + 1]!) /
        frames;
    }
  }

  if (mostFrames < MIN_FRAMES_FOR_REFRESH) return undefined;

  return REFRESH_RATES.map(rate => 1000 / rate).reduce((nearest, period) =>
    Math.abs(period - best) < Math.abs(nearest - best) ? period : nearest,
  );
};

/** Свернуть распределение в числа отчёта. */
export const getFrameStats = (
  histogram: IFrameHistogram,
  refreshMs = DEFAULT_REFRESH_MS,
): IFrameStats => {
  const { bins, overflowMs } = histogram;
  const frames = countFrames(histogram);
  const overflow = bins[LIMIT_MS]!;
  const overflowAverage = overflow === 0 ? 0 : overflowMs / overflow;
  let longFrames = 0;
  let droppedFrames = 0;
  let worstMs = 0;

  bins.forEach((count, bin) => {
    if (count === 0) return;

    const ms = bin === LIMIT_MS ? overflowAverage : bin;

    worstMs = ms;
    if (ms > refreshMs * LONG_FRAME_PERIODS) longFrames += count;
    droppedFrames += count * Math.max(0, Math.round(ms / refreshMs) - 1);
  });

  return {
    frames,
    longFrames,
    droppedFrames,
    refreshMs,
    worstMs,
    medianMs: frames === 0 ? 0 : getPercentile(histogram, frames * 0.5),
    p95Ms: frames === 0 ? 0 : getPercentile(histogram, frames * 0.95),
  };
};
