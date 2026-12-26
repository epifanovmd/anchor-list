import type { FC, ReactNode } from "react";
import { memo, useCallback, useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "./IconButton";
import { SettingsSheet } from "./SettingsSheet";
import { SlidersIcon } from "./SlidersIcon";
import { useTheme } from "./theme";
import { Txt } from "./Txt";

interface IScreenProps {
  title: string;
  onBack: () => void;
  /** Настройки стенда; открываются кнопкой в заголовке. */
  settings?: ReactNode;
  children: ReactNode;
}

/**
 * Экран стенда: заголовок, содержимое и лист настроек поверх.
 *
 * Настройки убраны из потока: список обязан занимать почти весь экран, иначе
 * стенд проверяет не тот размер вьюпорта, что будет в приложении.
 *
 * Верхний отступ берётся из safe area, а не из константы: вырез и статус-бар
 * отличаются между устройствами, а заголовок обязан оказаться под ними на любом.
 */
export const Screen: FC<IScreenProps> = memo(
  ({ title, onBack, settings, children }) => {
    const { palette } = useTheme();
    const insets = useSafeAreaInsets();
    const [isOpen, setOpen] = useState(false);

    const toggle = useCallback(() => {
      Keyboard.dismiss();
      setOpen(value => !value);
    }, []);
    const close = useCallback(() => setOpen(false), []);

    return (
      <View style={[ss.screen, { backgroundColor: palette.background }]}>
        <View
          style={[
            ss.bar,
            {
              backgroundColor: palette.surface,
              borderBottomColor: palette.border,
              paddingTop: insets.top + 6,
            },
          ]}
        >
          <IconButton label={"Назад"} onPress={onBack}>
            <View style={[ss.chevron, { borderColor: palette.accent }]} />
          </IconButton>
          <Txt role={"title"} numberOfLines={1} style={ss.title}>
            {title}
          </Txt>
          {/* Пустой слот той же ширины: заголовок стоит по центру экрана. */}
          {settings === undefined ? (
            <View style={ss.side} />
          ) : (
            <IconButton label={"Настройки"} isActive={isOpen} onPress={toggle}>
              <SlidersIcon color={palette.accent} />
            </IconButton>
          )}
        </View>

        {children}

        {settings === undefined ? null : (
          <SettingsSheet isOpen={isOpen} onClose={close}>
            {settings}
          </SettingsSheet>
        )}
      </View>
    );
  },
);

Screen.displayName = "Screen";

const ss = StyleSheet.create({
  bar: {
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 8,
    paddingBottom: 8,
    paddingHorizontal: 12,
  },
  chevron: {
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    height: 11,
    marginLeft: 4,
    transform: [{ rotate: "45deg" }],
    width: 11,
  },
  screen: { flex: 1 },
  side: { width: 36 },
  title: { flex: 1, textAlign: "center" },
});
