import { useAnchorListItemHighlight } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo } from "react";
import { interpolateColor, useAnimatedStyle } from "react-native-reanimated";

import type { ChatRowData } from "../../data";
import { ChatRow } from "../../rows";
import { useTheme } from "../../ui";
import type { HighlightStyle } from "./navigation-settings";

interface IHighlightedRowProps {
  row: ChatRowData;
  variant: HighlightStyle;
}

/**
 * Строка, подсвечивающаяся после перехода к ней.
 *
 * Список отдаёт только момент и длительности — `progress` идёт от нуля к единице
 * и обратно на UI-потоке, — а вид выбирает строка. Подсвечивается пузырь, а не
 * слот: эффект на слоте показал бы его границы.
 */
export const HighlightedRow: FC<IHighlightedRowProps> = memo(
  ({ row, variant }) => {
    const { palette } = useTheme();
    const { progress } = useAnchorListItemHighlight();
    const { bubble, accent, accentSoft } = palette;

    const bubbleStyle = useAnimatedStyle(() => {
      const mix = (to: string) =>
        interpolateColor(progress.value, [0, 1], [bubble, to]);

      return {
        backgroundColor: variant === "background" ? mix(accentSoft) : bubble,
        borderColor: variant === "outline" ? mix(accent) : bubble,
        borderWidth: 2,
        transform: [
          { scale: variant === "pulse" ? 1 + 0.04 * progress.value : 1 },
        ],
      };
    });

    return <ChatRow row={row} bubbleStyle={bubbleStyle} />;
  },
);

HighlightedRow.displayName = "HighlightedRow";
