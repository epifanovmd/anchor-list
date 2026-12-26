import type { FC } from "react";

import { SettingsForm, useSettings } from "../../settings";
import { DebugToggles, Screen } from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import { getHoldListKey, HOLD_DEFAULTS, HOLD_SECTIONS } from "./hold-settings";
import { HoldStage } from "./HoldStage";

/**
 * Стенд компенсации позиции.
 *
 * Операция × место на экране × положение ленты — всё, от чего зависит
 * удержание. После каждого изменения стенд сам говорит, устояла ли строка,
 * которая обязана была стоять: её место спрашивается у нативного слоя.
 */
export const HoldPositionDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(HOLD_DEFAULTS);

  return (
    <Screen
      title={"Компенсация позиции"}
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={HOLD_SECTIONS} settings={settings} />
          <DebugToggles channels={["mvcp", "layout", "scroll", "edges"]} />
        </>
      }
    >
      <HoldStage
        key={getHoldListKey(settings.values)}
        settings={settings.values}
      />
    </Screen>
  );
};

HoldPositionDemo.displayName = "HoldPositionDemo";
