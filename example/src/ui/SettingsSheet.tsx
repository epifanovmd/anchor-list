import type { FC, ReactNode } from "react";
import { memo, useCallback, useEffect } from "react";
import type { LayoutChangeEvent } from "react-native";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActionChip } from "./ActionChip";
import { useTheme } from "./theme";
import { Txt } from "./Txt";

const SLIDE_MS = 240;
/** Пока высота не измерена, лист обязан быть заведомо за экраном. */
const UNMEASURED_HEIGHT = 2000;

interface ISettingsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Лист настроек стенда поверх нижней части экрана.
 *
 * Без затемнения: переключив проп, надо сразу видеть, что стало со списком над
 * листом. Содержимое смонтировано всегда — вместе с ним живут тумблеры
 * диагностики, а они обязаны включиться раньше первой раскладки списка.
 */
export const SettingsSheet: FC<ISettingsSheetProps> = memo(
  ({ isOpen, onClose, children }) => {
    const { palette } = useTheme();
    const insets = useSafeAreaInsets();
    const height = useSharedValue(UNMEASURED_HEIGHT);
    const progress = useSharedValue(0);

    useEffect(() => {
      progress.value = withTiming(isOpen ? 1 : 0, {
        duration: SLIDE_MS,
        easing: Easing.out(Easing.cubic),
      });
    }, [isOpen, progress]);

    const style = useAnimatedStyle(() => ({
      // Закрытый лист не виден и доступности: иначе его строки читались бы.
      opacity: progress.value === 0 ? 0 : 1,
      transform: [{ translateY: (1 - progress.value) * height.value }],
    }));

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        height.value = event.nativeEvent.layout.height;
      },
      [height],
    );

    return (
      <Animated.View
        accessibilityElementsHidden={!isOpen}
        importantForAccessibility={isOpen ? "auto" : "no-hide-descendants"}
        onLayout={handleLayout}
        pointerEvents={isOpen ? "auto" : "none"}
        style={[
          ss.sheet,
          { backgroundColor: palette.surface, borderColor: palette.border },
          style,
        ]}
      >
        <View style={ss.head}>
          <Txt role={"title"}>{"Настройки"}</Txt>
          <ActionChip title={"Готово"} onPress={onClose} />
        </View>
        <ScrollView
          contentContainerStyle={[
            ss.content,
            { paddingBottom: insets.bottom + 16 },
          ]}
        >
          {children}
        </ScrollView>
      </Animated.View>
    );
  },
);

SettingsSheet.displayName = "SettingsSheet";

const ss = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 12 },
  head: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    bottom: 0,
    boxShadow: "0px -4px 24px rgba(0, 0, 0, 0.16)",
    left: 0,
    maxHeight: "62%",
    position: "absolute",
    right: 0,
  },
});
