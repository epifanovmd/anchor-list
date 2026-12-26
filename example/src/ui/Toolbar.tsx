import type { FC, ReactNode } from "react";
import { memo } from "react";
import { ScrollView, StyleSheet } from "react-native";

interface IToolbarProps {
  children: ReactNode;
}

/**
 * Ряд действий стенда в одну строку.
 *
 * Прокручивается вбок, а не переносится: перенос съедал бы высоту у списка,
 * ради которого стенд и открыт.
 */
export const Toolbar: FC<IToolbarProps> = memo(({ children }) => (
  <ScrollView
    horizontal
    keyboardShouldPersistTaps={"handled"}
    showsHorizontalScrollIndicator={false}
    style={ss.scroll}
    contentContainerStyle={ss.content}
  >
    {children}
  </ScrollView>
));

Toolbar.displayName = "Toolbar";

const ss = StyleSheet.create({
  content: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  scroll: { flexGrow: 0 },
});
