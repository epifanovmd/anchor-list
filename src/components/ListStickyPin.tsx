import React, { memo, useEffect, useMemo } from "react";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from "react-native-reanimated";

import { getStickyOffset, isPinnedAtEdge } from "../core";
import {
  formatDebugValues,
  logStickyPin,
  STICKY_OVERLAY_EVENT,
} from "../debug";
import { debugClock, debugFlag, logFromWorklet } from "../debug/debug-worklet";
import { useListSignal, useStickyAnchor } from "../hooks";
import {
  ListItemFrameProvider,
  ListItemKeyProvider,
  POSITION_OUT_OF_VIEW,
  useListHorizontal,
  useListStickyPinned,
  useListStickyScroll,
} from "../model";
import type { IAnchorListStickyConfig } from "../types";
import { getAxisPinStyle, getAxisTranslate } from "./axis";
import type { IAnchorListStickyOverlayProps } from "./ListStickyOverlay";
import { resolveOverlayRenderer } from "./sticky-placement";

interface IAnchorListStickyPinProps extends IAnchorListStickyOverlayProps {
  config: IAnchorListStickyConfig;
}

/**
 * Прилипшая копия одной кромки.
 *
 * Видимость решается на UI-потоке тем же предикатом, что прячет копию внутри
 * контента: обе записи считаются в один проход мапперов и не могут разойтись
 * даже на кадр.
 */
export const ListStickyPin = memo<IAnchorListStickyPinProps>(
  ({ config, renderItem, extraData }) => {
    const scrollOffset = useListStickyScroll();
    const pinnedIndices = useListStickyPinned();
    const horizontal = useListHorizontal();

    const index =
      useListSignal(
        config.edge === "start"
          ? "activeStickyStartIndex"
          : "activeStickyEndIndex",
      ) ?? -1;
    const scrollLength = useListSignal("scrollLength") ?? 0;
    // Геометрия якоря — в координатах элементов, смещение скролла — нативное.
    const contentOrigin = useListSignal("contentOrigin") ?? 0;
    const { geometry, item, itemKey } = useStickyAnchor(index);

    const { edge } = config;
    const edgeOffset = config.offset;
    const stickySize = config.size ?? geometry?.size ?? 0;

    const motion =
      edge === "start" ? pinnedIndices.startMotion : pinnedIndices.endMotion;

    const debug = debugFlag("sticky");
    const clock = debugClock();
    /** Последняя напечатанная видимость копии в слое. */
    const debugVisible = useSharedValue("");

    const visible = useDerivedValue(() => {
      const shift = edgeOffset?.value ?? 0;
      const isPinned =
        geometry !== undefined &&
        isPinnedAtEdge({
          edge,
          position: geometry.position + motion.value.shift,
          size: geometry.size - motion.value.hidden,
          scrollLength,
          scroll: scrollOffset.value,
          contentOrigin,
          edgeOffset: shift,
          limit:
            geometry.limit === undefined
              ? undefined
              : geometry.limit + motion.value.shift,
          stickySize,
        });

      if (debug.value) {
        const values = formatDebugValues({
          visible: isPinned,
          shift: edge === "start" ? shift : -shift,
          scroll: scrollOffset.value,
          position: geometry?.position,
          limit: geometry?.limit,
        });

        if (values !== debugVisible.value) {
          debugVisible.value = values;
          logFromWorklet({
            clock,
            channel: "sticky",
            event: STICKY_OVERLAY_EVENT,
            key: `#${index}`,
            values,
          });
        }
      }

      return isPinned;
    });

    useAnimatedReaction(
      () => visible.value,
      isVisible => {
        const target =
          edge === "start"
            ? pinnedIndices.startVisible
            : pinnedIndices.endVisible;

        target.value = isVisible;
      },
    );

    const style = useAnimatedStyle(() => {
      const shift = edgeOffset?.value ?? 0;

      return {
        opacity: visible.value ? 1 : 0,
        // Отступ уводит копию внутрь вьюпорта, и с конечной кромки — в
        // обратную сторону: от начала контента у начальной, к началу у конечной.
        transform: getAxisTranslate(
          edge === "start" ? shift : -shift,
          horizontal,
        ),
      };
    });

    /**
     * Сдвиг копии относительно места якоря в раскладке — тот же, что у копии
     * внутри контента. Нужен хукам в поддереве копии: видимость строки они
     * считают от места, где строка нарисована, а копия нарисована у кромки.
     */
    const shift = useDerivedValue(() =>
      geometry === undefined
        ? 0
        : getStickyOffset({
            edge,
            position: geometry.position,
            size: geometry.size,
            scrollLength,
            scroll: scrollOffset.value,
            contentOrigin,
            edgeOffset: edgeOffset?.value ?? 0,
            limit: geometry.limit,
            stickySize,
          }),
    );
    const frame = useMemo(
      () => ({
        position: geometry?.position ?? POSITION_OUT_OF_VIEW,
        size: geometry?.size ?? 0,
        shift,
      }),
      [geometry, shift],
    );

    const content = resolveOverlayRenderer(config, renderItem);
    const rendered =
      content !== undefined && geometry !== undefined ? index : -1;

    logStickyPin({
      edge: config.edge,
      active: index,
      rendered,
      hasRenderer: content !== undefined,
      position: geometry?.position,
      size: geometry?.size,
      limit: geometry?.limit,
    });

    // После коммита, а не во время: копия внутри контента прячется по этому
    // значению, и до отрисовки слоя прятаться ей нельзя.
    useEffect(() => {
      const target =
        config.edge === "start" ? pinnedIndices.start : pinnedIndices.end;

      target.value = rendered;

      return () => {
        target.value = -1;
      };
    }, [config.edge, pinnedIndices, rendered]);

    // Элементом, а не вызовом в разметке: копия перерисовывается и от чужих
    // причин — сменились границы вьюпорта, поехала геометрия, — а содержимое
    // её зависит только от самого элемента.
    const children = useMemo(
      () =>
        content !== undefined && rendered >= 0 && itemKey !== undefined
          ? content({ item, index: rendered, itemKey, type: "", extraData })
          : null,
      [content, item, rendered, itemKey, extraData],
    );

    if (content === undefined) return null;

    // Узел смонтирован всегда, даже когда прилипшего якоря нет: новый
    // анимированный узел коммитится с базовым стилем, снятым при первом
    // рендере, и на кадр показал бы копию не там, где она нужна.
    return (
      <Animated.View
        style={[getAxisPinStyle(edge, horizontal), style]}
        pointerEvents={"none"}
      >
        {rendered >= 0 && itemKey !== undefined ? (
          // Копия в слое — отдельное поддерево, и ключ ей нужен по той же
          // причине, что и строке внутри контента: якорь меняется на ходу, а
          // узел остаётся тем же.
          <ListItemKeyProvider value={itemKey}>
            <ListItemFrameProvider value={frame}>
              {children}
            </ListItemFrameProvider>
          </ListItemKeyProvider>
        ) : null}
      </Animated.View>
    );
  },
);

ListStickyPin.displayName = "ListStickyPin";
