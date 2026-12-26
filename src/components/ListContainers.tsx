import React, { ComponentType, memo, useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import type { IAlignMotion } from "../core";
import { useListSignals } from "../hooks";
import { useListHorizontal } from "../model";
import type { IAnchorListRenderItemProps } from "../types";
import {
  getAxisAnchorStyle,
  getAxisLengthStyle,
  getAxisTranslate,
} from "./axis";
import { ListItemContainer } from "./ListItemContainer";

interface IAnchorListContainersProps {
  renderItem: (props: IAnchorListRenderItemProps<unknown>) => React.ReactNode;
  extraData: unknown;
  ItemSeparatorComponent?: ComponentType<unknown> | null;
  /** Длительность плавного изменения размера строк, мс; 0 — скачком. */
  resizeDuration: number;
  /**
   * Сдвиг к концу оси, прижимающий короткий контент, — за вычетом того, что уже
   * поставила раскладка (`alignSize`).
   *
   * Целиком на UI-потоке он отставал бы от раскладки на кадр, и низ короткого
   * чата подпрыгивал бы на каждой вставке и порции растущего сообщения.
   */
  alignMotion: SharedValue<IAlignMotion>;
}

const SIGNALS = [
  "numContainers",
  "totalSize",
  "readyToRender",
  "concealed",
  "alignSize",
] as const;

/**
 * Слой контейнеров.
 *
 * Задаёт длину контента вдоль оси по суммарному размеру элементов — контейнеры
 * внутри позиционированы абсолютно и на неё не влияют. До первого готового
 * кадра слой прозрачен: иначе виден скачок с оценочных размеров на измеренные.
 * То же — на время перехода после подмены данных целиком.
 *
 * Короткий контент прижимает к концу сдвиг слоя, а не отступ в раскладке: длина
 * контента от него не меняется, поэтому список остаётся непрокручиваемым, пока
 * контент помещается на экран. Сдвиг ставится вместе с позициями строк, а ход
 * клавиатуры добавляет трансформ на UI-потоке.
 */
export const ListContainers = memo<IAnchorListContainersProps>(
  ({
    renderItem,
    extraData,
    ItemSeparatorComponent,
    resizeDuration,
    alignMotion,
  }) => {
    const [
      numContainers = 0,
      totalSize = 0,
      readyToRender = false,
      concealed = false,
      alignSize = 0,
    ] = useListSignals(SIGNALS);
    const horizontal = useListHorizontal();

    const containers = useMemo(() => {
      const ids: number[] = [];

      for (let id = 0; id < numContainers; id++) ids.push(id);

      return ids;
    }, [numContainers]);

    const style = useMemo(
      () => [
        getAxisLengthStyle(totalSize, horizontal),
        getAxisAnchorStyle(alignSize, horizontal),
        { opacity: readyToRender && !concealed ? 1 : 0 },
      ],
      [totalSize, alignSize, readyToRender, concealed, horizontal],
    );

    const alignStyle = useAnimatedStyle(() => ({
      transform: getAxisTranslate(alignMotion.value.motion, horizontal),
    }));

    return (
      <Animated.View style={[style, alignStyle]}>
        {containers.map(id => (
          <ListItemContainer
            key={id}
            id={id}
            renderItem={renderItem}
            extraData={extraData}
            ItemSeparatorComponent={ItemSeparatorComponent}
            resizeDuration={resizeDuration}
          />
        ))}
      </Animated.View>
    );
  },
);

ListContainers.displayName = "ListContainers";
