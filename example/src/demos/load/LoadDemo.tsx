import type { FC } from "react";

import { SettingsForm, useSettings } from "../../settings";
import { DebugToggles, Screen } from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import { LOAD_DEFAULTS, LOAD_SECTIONS } from "./load-settings";
import { LoadStage } from "./LoadStage";

/**
 * Стенд нагрузки.
 *
 * Числа замера — на экране, раз в секунду, пока список двигается. Диагностика
 * и замер спорят за одни и те же кадры: включать печать стоит, только когда
 * числа уже показали, куда смотреть.
 */
export const LoadDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(LOAD_DEFAULTS);
  const { itemCount, recycleItems, hasKnownHeights } = settings.values;

  return (
    <Screen
      title={"Нагрузка"}
      isPerfExpanded
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={LOAD_SECTIONS} settings={settings} />
          <DebugToggles channels={["layout", "scroll"]} />
        </>
      }
    >
      <LoadStage
        key={`${itemCount},${recycleItems},${hasKnownHeights}`}
        settings={settings.values}
      />
    </Screen>
  );
};

LoadDemo.displayName = "LoadDemo";
