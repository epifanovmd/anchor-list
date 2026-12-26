import { useCallback, useMemo, useState } from "react";

/** Настройки стенда и способ их менять. */
export interface ISettings<TValues> {
  values: TValues;
  change: <TKey extends keyof TValues>(key: TKey, value: TValues[TKey]) => void;
  reset: () => void;
}

/** Значения настроек экрана; живут, пока он открыт. */
export const useSettings = <TValues extends object>(
  defaults: TValues,
): ISettings<TValues> => {
  const [values, setValues] = useState(defaults);

  const change = useCallback<ISettings<TValues>["change"]>(
    (key, value) => setValues(current => ({ ...current, [key]: value })),
    [],
  );
  const reset = useCallback(() => setValues(defaults), [defaults]);

  return useMemo(() => ({ values, change, reset }), [values, change, reset]);
};
