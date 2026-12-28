import AsyncStorage from "@react-native-async-storage/async-storage";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderActions } from "@/components/native/HeaderActions";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { deleteMyAccount } from "@/lib/api.gen";
import { signOut, useSession } from "@/lib/supabase-auth";
import { space } from "@/lib/theme";

export default function AccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [busy, setBusy] = useState(false);

  const deleteAccount = () => {
    Alert.alert(
      "Delete your Marginal account?",
      "This permanently removes your library, reading progress, notes, highlights, and account. This can’t be undone.",
      [
        { text: "Keep account", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: () => void (async () => {
            setBusy(true);
            try {
              await deleteMyAccount({ confirm: "delete" });
              if (session?.user.id) {
                const keys = await AsyncStorage.getAllKeys();
                const prefix = `marginal-`;
                await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(prefix)));
              }
              await signOut();
              router.replace("/account-deleted");
            } catch {
              Alert.alert("Account not deleted", "Marginal couldn’t delete the account. Check your connection and try again.");
            } finally {
              setBusy(false);
            }
          })(),
        },
      ],
    );
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: true, headerLargeTitleEnabled: true, title: "Account" }} />
      <HeaderActions actions={[{ icon: "book", label: "Reading", onPress: () => router.replace("/") }]} />
      <FlatList
        data={[]}
        renderItem={() => null}
        ListHeaderComponent={
          <View className="pt-4">
            <Text className="mb-3 text-[13px] font-semibold uppercase tracking-[1.4px] text-muted-foreground">Marginal account</Text>
            <View className="border-b border-border py-5">
              <Text className="text-[13px] text-muted-foreground">Signed in as</Text>
              <Text className="mt-1 text-[17px] font-medium text-foreground">{session?.user.email ?? "Your account"}</Text>
            </View>
            <View className="mt-5 border-b border-border py-5">
              <Text className="text-[13px] text-muted-foreground">Your reading room</Text>
              <Text className="mt-2 text-[15px] leading-6 text-foreground">
                Your books, highlights, notes, and saved place are shared with your Marginal account on the web.
              </Text>
            </View>
            <Pressable accessibilityRole="button" className="mt-5 min-h-[56px] flex-row items-center justify-between border-b border-border active:bg-secondary" onPress={() => router.push("/privacy")}>
              <Text className="text-[16px] text-foreground">Privacy policy</Text>
              <Text className="text-[14px] text-primary">Read</Text>
            </Pressable>
            <Button className="mt-8 min-h-[52px]" variant="tinted" onPress={() => void signOut().then(() => router.replace("/"))}>Sign out</Button>
            <View className="mt-8 border-t border-border pt-7">
              <Text className="text-[16px] font-semibold text-foreground">Delete account</Text>
              <Text className="mt-2 text-[14px] leading-5 text-muted-foreground">
                Permanently remove your books, chapters, reading progress, notes, highlights, and account.
              </Text>
              <Button className="mt-4 min-h-[52px]" variant="ghost" disabled={busy} onPress={deleteAccount}>
                {busy ? "Deleting account…" : "Delete account"}
              </Button>
            </View>
            <View style={{ height: insets.bottom + space.pause }} />
          </View>
        }
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: space.margin }}
      />
    </View>
  );
}