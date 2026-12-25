import type { FC } from "react";
import { memo, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { Txt, useTheme } from "../ui";

const SIZE = 40;
/** Зазор между кнопкой и верхней кромкой панели ввода. */
const GAP = 12;
const BADGE_SIZE = 18;
const SHOW_MS = 220;
const HIDE_MS = 160;
/** Новое сообщение на мгновение уводит от конца — пока лента к нему едет. */
const APPEAR_DELAY_MS = 400;
/** Насколько кнопка уходит вниз и сжимается, исчезая. */
const HIDDEN_SHIFT = 14;
const HIDDEN_SCALE = 0.6;

interface IJumpToEndButtonProps {
  /**
   * Нижний отступ контента. Тот же, что отдан списку, — иначе кнопка и контент
   * кончаются на разных линиях.
   */
  bottomInset: SharedValue<number>;
  /** Список у нижнего края — тогда кнопка не нужна. */
  isAtEnd: SharedValue<boolean>;
  /** Непрочитанные: счётчик на кнопке; без него или с нулём его нет. */
  count?: number;
  onPress: () => void;
}

/**
 * Кнопка возврата к концу списка.
 *
 * Позиция и видимость считаются на UI-потоке: `isAtEnd` приходит из
 * `sharedValues` списка, отступ — из той же величины, что получает контент.
 * Через React не проходит ничего, поэтому кнопка едет вместе с клавиатурой в
 * один кадр с ней, а не догоняет её через рендер.
 *
 * Двигается трансформом, а не `bottom`: тот пересчитывал бы раскладку на каждом
 * кадре анимации.
 *
 * Появляется и исчезает целиком, вместе со счётчиком: одна прозрачность
 * выглядела бы таянием. Тень — `boxShadow`, а не `elevation`: ту Android рисует
 * отдельно, под полупрозрачной кнопкой, и на исчезании она видна тёмным кругом.
 */
export const JumpToEndButton: FC<IJumpToEndButtonProps> = memo(
  ({ bottomInset, isAtEnd, count = 0, onPress }) => {
    const { palette } = useTheme();
    // Счётчик обнуляется в тот же миг, когда кнопка начинает исчезать: число
    // держится прежним, пока она видна, иначе бейдж пропадал бы раньше неё.
    const [shownCount, setShownCount] = useState(count);

    useEffect(() => {
      if (count > 0) {
        setShownCount(count);

        return;
      }

      const timer = setTimeout(() => setShownCount(0), HIDE_MS);

      return () => clearTimeout(timer);
    }, [count]);

    const progress = useDerivedValue(() =>
      isAtEnd.value
        ? withTiming(0, { duration: HIDE_MS, easing: Easing.in(Easing.quad) })
        : withDelay(
            APPEAR_DELAY_MS,
            withTiming(1, {
              duration: SHOW_MS,
              easing: Easing.out(Easing.back(1.4)),
            }),
          ),
    );

    const containerStyle = useAnimatedStyle(() => ({
      // Кривая появления чуть перелетает единицу: прозрачности это ни к чему.
      opacity: Math.min(1, progress.value),
      transform: [
        {
          translateY:
            -(bottomInset.value + GAP) + (1 - progress.value) * HIDDEN_SHIFT,
        },
        { scale: HIDDEN_SCALE + (1 - HIDDEN_SCALE) * progress.value },
      ],
      // Видимость считается на UI-потоке, поэтому pointerEvents задаётся стилем,
      // а не пропом: React не должен перехватывать тапы скрытой кнопки.
      pointerEvents: isAtEnd.value ? "none" : "auto",
    }));

    return (
      <Animated.View style={[ss.container, containerStyle]}>
        <Pressable
          onPress={onPress}
          accessibilityRole={"button"}
          accessibilityLabel={"К последним сообщениям"}
          style={[
            ss.button,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={[ss.chevron, { borderColor: palette.accent }]} />
        </Pressable>
        {shownCount > 0 ? (
          <View pointerEvents={"none"} style={ss.badgeSlot}>
            <View style={[ss.badge, { backgroundColor: palette.accent }]}>
              <Txt
                role={"caption"}
                style={[ss.badgeText, { color: palette.accentText }]}
              >
                {shownCount > 99 ? "99+" : String(shownCount)}
              </Txt>
            </View>
          </View>
        ) : null}
      </Animated.View>
    );
  },
);

JumpToEndButton.displayName = "JumpToEndButton";

const ss = StyleSheet.create({
  // Круг, пока число в одну цифру: высота и наименьшая ширина равны.
  badge: {
    alignItems: "center",
    borderRadius: BADGE_SIZE / 2,
    height: BADGE_SIZE,
    justifyContent: "center",
    minWidth: BADGE_SIZE,
    paddingHorizontal: 5,
  },
  // Во всю ширину кнопки: бейдж встаёт по её оси при любой длине числа.
  badgeSlot: {
    alignItems: "center",
    left: 0,
    position: "absolute",
    right: 0,
    top: -BADGE_SIZE / 2,
  },
  // Android добавляет строке поля шрифта, и цифра съезжает вниз.
  badgeText: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
    includeFontPadding: false,
    lineHeight: 14,
    textAlign: "center",
  },
  button: {
    alignItems: "center",
    borderRadius: SIZE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: "0px 2px 8px rgba(0, 0, 0, 0.18)",
    height: SIZE,
    justifyContent: "center",
    width: SIZE,
  },
  // Фигурой, а не символом «↓»: он из системного шрифта и на платформах разный.
  chevron: {
    borderBottomWidth: 2,
    borderRightWidth: 2,
    height: 11,
    marginTop: -5,
    transform: [{ rotate: "45deg" }],
    width: 11,
  },
  container: { bottom: 0, position: "absolute", right: 12, width: SIZE },
});
