import type { FC } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Txt } from "../../ui";
import type { DemoId } from "../demo-registry";
import { DEMOS } from "../demo-registry";
import { DemoCard } from "./DemoCard";

interface IDemoGalleryProps {
  onOpen: (id: DemoId) => void;
}

/** Витрина стендов. */
export const DemoGallery: FC<IDemoGalleryProps> = ({ onOpen }) => {
  const { top, bottom } = useSafeAreaInsets();

  return (
    <ScrollView
      // Отступом самого списка, а не содержимого: карточки не должны заезжать
      // под статус-бар.
      style={{ marginTop: top }}
      contentContainerStyle={[ss.content, { paddingBottom: bottom + 16 }]}
    >
      <View style={ss.head}>
        <Txt role={"heading"}>{"AnchorList"}</Txt>
        <Txt role={"body"} muted>
          {"Настройки каждого стенда — по кнопке в его заголовке"}
        </Txt>
      </View>
      {DEMOS.map(entry => (
        <DemoCard key={entry.id} entry={entry} onPress={onOpen} />
      ))}
    </ScrollView>
  );
};

DemoGallery.displayName = "DemoGallery";

const ss = StyleSheet.create({
  content: { gap: 10, paddingHorizontal: 16 },
  head: { gap: 2, paddingBottom: 8, paddingTop: 12 },
});
