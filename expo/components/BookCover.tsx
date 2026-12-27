import { SymbolView } from "expo-symbols";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { symbolProps } from "@/lib/symbols";
import { radius, useThemeColors } from "@/lib/theme";

export function BookCover({
  uri,
  width,
  height,
}: {
  uri: string | null;
  width: number;
  height: number;
}) {
  const colors = useThemeColors();
  return (
    <View
      accessible={false}
      style={{
        width,
        height,
        overflow: "hidden",
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        backgroundColor: colors.secondary,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {uri ? (
        <Image source={{ uri }} contentFit="cover" transition={200} style={{ width, height }} />
      ) : (
        <SymbolView {...symbolProps("book.fill")} size={28} tintColor={colors.mutedForeground} />
      )}
    </View>
  );
}