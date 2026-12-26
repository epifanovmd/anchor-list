import type { ReactElement } from "react";
import { StyleSheet, View } from "react-native";

import type { ISegment } from "../ui";
import { ActionChip, Section, Segmented, ToggleRow } from "../ui";
import type { ISettingsSection } from "./settings-schema";
import type { ISettings } from "./useSettings";

interface ISettingsFormProps<TValues> {
  sections: readonly ISettingsSection<TValues>[];
  settings: ISettings<TValues>;
}

/**
 * Форма по описанию настроек.
 *
 * Новая настройка — строка в схеме экрана: форма о конкретных стендах не знает.
 */
export const SettingsForm = <TValues extends object>({
  sections,
  settings: { values, change, reset },
}: ISettingsFormProps<TValues>): ReactElement => (
  <>
    {sections.map(({ title, fields }) => (
      <Section key={title} title={title}>
        {fields.map(field => {
          const key = field.key as keyof TValues;
          // Схема уже связала вид поля с типом значения; внутри обобщённой
          // функции TypeScript этой связи не видит.
          const handleChange = (value: unknown) =>
            change(key, value as TValues[typeof key]);

          return field.kind === "toggle" ? (
            <ToggleRow
              key={field.key}
              title={field.title}
              hint={field.hint}
              value={values[key] as boolean}
              onChange={handleChange}
            />
          ) : (
            <Segmented
              key={field.key}
              title={field.title}
              options={field.options as readonly ISegment<string | number>[]}
              value={values[key] as string | number}
              onChange={handleChange}
            />
          );
        })}
      </Section>
    ))}
    <View style={ss.reset}>
      <ActionChip title={"Вернуть исходные"} onPress={reset} />
    </View>
  </>
);

const ss = StyleSheet.create({ reset: { alignSelf: "center" } });
