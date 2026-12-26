import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { LiveNumber, MeterBar, SignalDot, Txt, useTheme } from "../../ui";
import type { StateSignals } from "./useStateSignals";

/** Потолок шкалы скорости, px/мс: обычный бросок укладывается с запасом. */
const VELOCITY_SCALE = 12;

interface ISignalsPanelProps {
  signals: StateSignals;
}

/** Состояние с UI-потока: меняется каждым кадром без единого рендера. */
export const SignalsPanel: FC<ISignalsPanelProps> = memo(({ signals }) => {
  const { palette } = useTheme();

  return (
    <View style={[ss.card, { backgroundColor: palette.panel }]}>
      <Txt role={"caption"} style={ss.title}>
        {"sharedValues — UI-поток, без рендеров"}
      </Txt>
      <MeterBar
        label={"Смещение, pt"}
        value={signals.scrollOffset}
        max={signals.maxScroll}
        readout={<LiveNumber value={signals.scrollOffset} digits={0} />}
      />
      <MeterBar
        label={"Скорость, pt/мс"}
        value={signals.velocity}
        max={VELOCITY_SCALE}
        origin={"center"}
        readout={<LiveNumber value={signals.velocity} digits={2} />}
      />
      <View style={ss.dots}>
        <SignalDot label={"палец"} value={signals.isDragging} />
        <SignalDot label={"инерция"} value={signals.isMomentum} />
        <SignalDot label={"начало"} value={signals.isAtStart} />
        <SignalDot label={"у начала"} value={signals.isNearStart} />
        <SignalDot label={"у конца"} value={signals.isNearEnd} />
        <SignalDot label={"конец"} value={signals.isAtEnd} />
        <SignalDot
          label={"прилипнет"}
          value={signals.isWithinMaintainScrollAtEndThreshold}
        />
      </View>
    </View>
  );
});

SignalsPanel.displayName = "SignalsPanel";

const ss = StyleSheet.create({
  card: { borderRadius: 14, gap: 8, marginHorizontal: 12, padding: 12 },
  dots: { columnGap: 12, flexDirection: "row", flexWrap: "wrap", rowGap: 4 },
  title: { fontWeight: "600" },
});
