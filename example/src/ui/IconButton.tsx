import type { FC, ReactNode } from "react";
import { memo } from "react";
import { Pressable, StyleSheet } from "react-native";

import { useTheme } from "./theme";

interface IIconButtonProps {
  label: string;
  isActive?: boolean;
  onPress: () => void;
  children: ReactNode;
}

/** Круглая кнопка в заголовке. */
export const IconButton: FC<IIconButtonProps> = memo(
  ({ label, isActive = false, onPress, children }) => {
    const { palette } = useTheme();

    return (
      <Pressable
        accessibilityLabel={label}
        accessibilityRole={"button"}
        accessibilityState={{ expanded: isActive }}
        hitSlop={8}
        onPress={onPress}
        style={({ pressed }) => [
          ss.button,
          { backgroundColor: isActive ? palette.accentSoft : palette.panel },
          pressed && ss.pressed,
        ]}
      >
        {children}
      </Pressable>
    );
  },
);

IconButton.displayName = "IconButton";

const ss = StyleSheet.create({
  button: {
    alignItems: "center",
    borderRadius: 18,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  pressed: { opacity: 0.6 },
});
