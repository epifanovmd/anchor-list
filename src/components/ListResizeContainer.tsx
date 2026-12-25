import type { FC, ReactNode } from "react";

import type { IResizeMotion } from "../hooks";
import { useResizeMotion } from "../hooks";

interface IListResizeContainerProps {
  id: number;
  duration: number;
  children: (resize: IResizeMotion) => ReactNode;
}

/**
 * Ход плавного изменения размера для одного контейнера.
 *
 * Отдельным компонентом: пока проп выключен, строкам не достаётся ни одной
 * shared value.
 */
export const ListResizeContainer: FC<IListResizeContainerProps> = ({
  id,
  duration,
  children,
}) => children(useResizeMotion(id, duration));

ListResizeContainer.displayName = "ListResizeContainer";
