import type { ISegment } from "../ui";

/** Настройка «включено или нет». */
export interface IToggleField<TKey extends string> {
  kind: "toggle";
  key: TKey;
  title: string;
  /** Что увидит пользователь, переключив: одной короткой фразой. */
  hint?: string;
}

/** Настройка «одно из нескольких». */
export interface IChoiceField<TKey extends string, TValue> {
  kind: "choice";
  key: TKey;
  title: string;
  options: readonly ISegment<TValue>[];
}

/**
 * Описание одной настройки.
 *
 * Вид поля выводится из типа значения: логическому полагается переключатель,
 * остальным — выбор. Опечатка в ключе или чужой вариант не соберутся.
 */
export type SettingField<TValues> = {
  [TKey in keyof TValues & string]: TValues[TKey] extends boolean
    ? IToggleField<TKey>
    : IChoiceField<TKey, TValues[TKey]>;
}[keyof TValues & string];

/** Группа настроек под общим заголовком. */
export interface ISettingsSection<TValues> {
  title: string;
  fields: readonly SettingField<TValues>[];
}
