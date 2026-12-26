import type { FC } from "react";
import { useCallback, useState } from "react";

import { SettingsForm, useSettings } from "../../settings";
import { DebugToggles, Screen } from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import {
  getNavigationListKey,
  NAVIGATION_DEFAULTS,
  NAVIGATION_SECTIONS,
} from "./navigation-settings";
import { NavigationStage } from "./NavigationStage";

/**
 * Стенд переходов и начального места.
 *
 * Переход к любой строке любым способом, подсветка цели, открытие списка на
 * заданном месте и возврат туда, где его закрыли. «Открыть заново» пересоздаёт
 * список — то же, что уйти с экрана и вернуться.
 */
export const NavigationDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(NAVIGATION_DEFAULTS);
  const [session, setSession] = useState(0);
  const reopen = useCallback(() => setSession(value => value + 1), []);

  return (
    <Screen
      title={"Переходы и позиция"}
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={NAVIGATION_SECTIONS} settings={settings} />
          <DebugToggles channels={["initial", "scroll", "mvcp"]} />
        </>
      }
    >
      <NavigationStage
        key={`${session},${getNavigationListKey(settings.values)}`}
        settings={settings.values}
        onReopen={reopen}
      />
    </Screen>
  );
};

NavigationDemo.displayName = "NavigationDemo";
