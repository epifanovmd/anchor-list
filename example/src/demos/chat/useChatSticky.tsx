import type { IAnchorListStickyConfig } from "@epifanovmd/anchor-list";
import { useMemo } from "react";

import type { ChatFeedRowData, IChatFeed } from "./chat-feed";
import { AVATAR_SIZE } from "./chat-feed";
import type { IChatSettings } from "./chat-settings";
import { ChatAvatar } from "./ChatAvatar";

/** Что прилипает в чате: даты целиком сверху, аватары групп снизу. */
export const useChatSticky = (
  { dayIndices, avatarIndices, groupStarts }: IChatFeed,
  {
    hasStickyDays,
    hasStickyAvatars,
  }: Pick<IChatSettings, "hasStickyDays" | "hasStickyAvatars">,
): IAnchorListStickyConfig<ChatFeedRowData>[] =>
  useMemo(() => {
    const configs: IAnchorListStickyConfig<ChatFeedRowData>[] = [];

    if (hasStickyDays) configs.push({ edge: "start", indices: dayIndices });
    if (hasStickyAvatars) {
      configs.push({
        edge: "end",
        groupStarts,
        indices: avatarIndices,
        mode: "offset",
        renderOverlay: row => <ChatAvatar row={row} />,
        size: AVATAR_SIZE,
      });
    }

    return configs;
  }, [dayIndices, avatarIndices, groupStarts, hasStickyDays, hasStickyAvatars]);
