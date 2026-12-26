import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import type { ChipTone, ISegment } from "../../ui";
import { ActionChip, Segmented, Toolbar } from "../../ui";
import type { HoldOperation, HoldPlace } from "./hold-operations";
import type { ISeries } from "./useSeries";

const PLACES: readonly ISegment<HoldPlace>[] = [
  { value: "start", title: "Начало" },
  { value: "above", title: "Выше" },
  { value: "top", title: "Верх" },
  { value: "middle", title: "Центр" },
  { value: "bottom", title: "Низ" },
  { value: "below", title: "Ниже" },
  { value: "end", title: "Конец" },
];

const OPERATIONS: readonly {
  value: HoldOperation;
  title: string;
  tone?: ChipTone;
}[] = [
  { value: "insert", title: "Вставить" },
  { value: "remove", title: "Удалить" },
  { value: "grow", title: "Растянуть" },
  { value: "shrink", title: "Сжать" },
  { value: "replace", title: "Заменить" },
  { value: "edit-remove", title: "Удалить + вырастить соседа" },
  { value: "insert-grow", title: "Вставить + вырастить соседа" },
  { value: "both-sides", title: "С двух сторон" },
];

/** Куда поставить ленту перед проверкой. */
export type HoldJump = "start" | "middle" | "end";

interface IHoldControlsProps {
  place: HoldPlace;
  count: number;
  series: ISeries;
  onPlaceChange: (place: HoldPlace) => void;
  onCountChange: () => void;
  onRun: (operation: HoldOperation) => void;
  onJump: (jump: HoldJump) => void;
}

/** Что сделать, где и со сколькими строками. */
export const HoldControls: FC<IHoldControlsProps> = memo(
  ({ place, count, series, onPlaceChange, onCountChange, onRun, onJump }) => (
    <>
      <Toolbar>
        <ActionChip
          tone={"accent"}
          title={series.isRunning ? "Стоп" : "Серия"}
          onPress={series.toggle}
        />
        <ActionChip title={"К началу"} onPress={() => onJump("start")} />
        <ActionChip title={"В середину"} onPress={() => onJump("middle")} />
        <ActionChip title={"К концу"} onPress={() => onJump("end")} />
      </Toolbar>
      <View style={ss.place}>
        <Segmented options={PLACES} value={place} onChange={onPlaceChange} />
      </View>
      <Toolbar>
        <ActionChip title={`× ${count}`} onPress={onCountChange} />
        {OPERATIONS.map(({ value, title, tone }) => (
          <ActionChip
            key={value}
            title={title}
            tone={tone}
            onPress={() => onRun(value)}
          />
        ))}
      </Toolbar>
    </>
  ),
);

HoldControls.displayName = "HoldControls";

const ss = StyleSheet.create({ place: { paddingHorizontal: 12 } });
