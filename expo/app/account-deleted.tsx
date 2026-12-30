import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { space } from "@/lib/theme";

export default function AccountDeletedScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 justify-center bg-background px-margin" style={{ paddingTop: insets.top + space.group, paddingBottom: insets.bottom + space.group }}>
      <Stack.Screen options={{ headerShown: false }} />
      <Text className="mb-5 text-[12px] font-semibold uppercase tracking-[2.4px] text-primary">Marginal</Text>
      <Text className="text-[30px] leading-[38px] text-foreground" style={{ fontFamily: "Georgia" }}>Your account has been deleted.</Text>
      <Text className="mt-4 text-[16px] leading-6 text-muted-foreground">Your Marginal books, reading place, notes, and highlights have been removed.</Text>
      <Button className="mt-8 min-h-[52px]" onPress={() => router.replace("/")}>Done</Button>
    </View>
  );
}