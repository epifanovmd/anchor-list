import React, { ComponentType, memo, useEffect, useMemo, useRef } from "react";
import { View } from "react-native";

import { useListSignals } from "../hooks";
import {
  ListItemFrameProvider,
  POSITION_OUT_OF_VIEW,
  useListHorizontal,
  useListRuntime,
} from "../model";
import type {
  AnchorListStickyEdge,
  IAnchorListRenderItemProps,
} from "../types";
import { getAxisSlotStyle } from "./axis";
import { getContainerSignalNames } from "./container-signals";
import type { IAnchorListItemContentProps } from "./ListItemContent";
import { ListItemContent } from "./ListItemContent";
import { ListStickyFrame } from "./ListStickyFrame";

interface IAnchorListItemContainerProps {
  /** Номер контейнера: им адресуются все его сигналы. */
  id: number;
  renderItem: (props: IAnchorListRenderItemProps<unknown>) => React.ReactNode;
  extraData: unknown;
  ItemSeparatorComponent?: ComponentType<unknown> | null;
}

/**
 * Контейнер — единица монтирования списка.
 *
 * Зачем нужен: строк в данных тысячи, а смонтированных контейнеров — по числу
 * тех, что помещаются в диапазон отрисовки. Контейнер переживает смену элемента:
 * ядро меняет его сигналы, и перерисовывается только он один.
 *
 * Всё, что он знает о своём содержимом, приходит адресными сигналами
 * ({@link getContainerSignalNames}), поэтому скролл, двигающий одну строку, не
 * задевает остальные.
 *
 * Прилипающий элемент оборачивается в {@link ListStickyFrame}, обычный — в
 * простую `View`: Reanimated-инфраструктура стоит мапперов на каждый кадр, и
 * заводить её для всех строк нельзя.
 */
export const ListItemContainer = memo<IAnchorListItemContainerProps>(
  ({ id, renderItem, extraData, ItemSeparatorComponent }) => {
    const runtime = useListRuntime();
    const horizontal = useListHorizontal();
    const signalNames = useMemo(() => getContainerSignalNames(id), [id]);
    const [
      position,
      itemKey,
      itemIndex,
      itemData,
      itemType,
      itemSize,
      stickyEdge,
      stickyLimit,
      clipped,
      scrollLength,
    ] = useListSignals(signalNames);

    const resolvedPosition = position ?? POSITION_OUT_OF_VIEW;
    const resolvedSize = itemSize ?? 0;
    const resolvedScrollLength = scrollLength ?? 0;
    // Геометрия строки для хуков внутри ячейки. Обычная строка не сдвигается;
    // у якоря сдвиг подставляет его рамка — она одна знает режим прилипания.
    const frame = useMemo(
      () => ({
        position: resolvedPosition,
        size: resolvedSize,
        shift: undefined,
      }),
      [resolvedPosition, resolvedSize],
    );

    /** Кромка, у которой строка стояла в последний раз, и её ключ. */
    const lastSticky = useRef<
      { key: string; edge: AnchorListStickyEdge } | undefined
    >(undefined);

    useEffect(() => {
      if (stickyEdge && itemKey !== undefined) {
        lastSticky.current = { key: itemKey, edge: stickyEdge };
      }
    }, [stickyEdge, itemKey]);

    if (itemKey === undefined || itemIndex === undefined) return null;

    // Строка перестала быть якорем, а рамку оставляет за собой: сменить её на
    // простую `View` — значит пересоздать содержимое. В чате это сообщение, на
    // которое пользователь смотрит: новое того же автора забрало у него аватар,
    // и картинка в пузыре загружалась бы заново. Рамка уйдёт со строкой.
    const frameEdge =
      stickyEdge ??
      (lastSticky.current?.key === itemKey
        ? lastSticky.current.edge
        : undefined);

    const resolvedItemType = itemType ?? "";
    const contentProps: IAnchorListItemContentProps = {
      id,
      itemKey,
      itemIndex,
      itemData,
      itemType: resolvedItemType,
      renderItem,
      extraData,
      ItemSeparatorComponent,
    };
    const contentKey = runtime.shouldRecycleItems()
      ? resolvedItemType
      : itemKey;

    if (frameEdge) {
      return (
        <ListStickyFrame
          edge={frameEdge}
          active={!!stickyEdge}
          position={resolvedPosition}
          size={resolvedSize}
          scrollLength={resolvedScrollLength}
          limit={stickyLimit}
          itemIndex={itemIndex}
          clipped={clipped ?? false}
        >
          {(offset, pinned) => (
            <ListItemContent
              key={contentKey}
              {...contentProps}
              stickyOffset={stickyEdge ? offset : undefined}
              stickyPinned={stickyEdge ? pinned : undefined}
            />
          )}
        </ListStickyFrame>
      );
    }

    const style = getAxisSlotStyle({
      position: resolvedPosition,
      clipSize: clipped ? resolvedSize : undefined,
      horizontal,
    });

    return (
      <View style={style}>
        <ListItemFrameProvider value={frame}>
          <ListItemContent key={contentKey} {...contentProps} />
        </ListItemFrameProvider>
      </View>
    );
  },
);

ListItemContainer.displayName = "ListItemContainer";
