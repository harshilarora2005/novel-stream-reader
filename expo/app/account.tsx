import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderActions } from "@/components/native/HeaderActions";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { deleteMyAccount } from "@/lib/api.gen";
import { clearReaderCache } from "@/lib/reader-cache";
import { signOut, useSession } from "@/lib/supabase-auth";
import { space } from "@/lib/theme";

export default function AccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deleteAccount = async () => {
    setBusy(true);
    setDeleteError(null);
    try {
      await deleteMyAccount({ confirm: "delete" });
      if (session?.user.id) await clearReaderCache(session.user.id);
      await signOut();
      router.replace("/account-deleted");
    } catch {
      setDeleteError("Marginal couldn’t delete the account. Check your connection and try again.");
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: true, headerLargeTitleEnabled: true, title: "Account" }} />
      <HeaderActions actions={[{ icon: "book", label: "Reading", onPress: () => router.replace("/") }]} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: space.margin, paddingTop: space.inset, paddingBottom: insets.bottom + space.pause }}
      >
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
            <Button
              className="mt-8 min-h-[52px]"
              variant="tinted"
              onPress={() => void (async () => {
                if (session?.user.id) await clearReaderCache(session.user.id);
                await signOut();
                router.replace("/");
              })()}
            >
              Sign out
            </Button>
            <View className="mt-8 border-t border-border pt-7">
              <Text className="text-[16px] font-semibold text-foreground">Delete account</Text>
              <Text className="mt-2 text-[14px] leading-5 text-muted-foreground">
                Permanently remove your books, chapters, reading progress, notes, highlights, and account.
              </Text>
              {deleteError ? <Text accessibilityRole="alert" className="mt-3 text-sm text-destructive">{deleteError}</Text> : null}
              {confirmDelete ? (
                <View className="mt-4 rounded-card bg-secondary p-4">
                  <Text className="text-[16px] font-semibold text-foreground">Delete your account for good?</Text>
                  <Text className="mt-2 text-[14px] leading-5 text-muted-foreground">This cannot be undone. Your reading room and account will be removed.</Text>
                  <Button variant="destructive" className="mt-4 min-h-[52px]" disabled={busy} onPress={() => void deleteAccount()}>
                    {busy ? "Deleting account…" : "Delete everything"}
                  </Button>
                  <Pressable accessibilityRole="button" className="mt-2 min-h-[44px] items-center justify-center active:opacity-70" disabled={busy} onPress={() => setConfirmDelete(false)}>
                    <Text className="text-[15px] text-primary">Keep my account</Text>
                  </Pressable>
                </View>
              ) : (
                <Button className="mt-4 min-h-[52px]" variant="ghost" disabled={busy} onPress={() => setConfirmDelete(true)}>
                  Delete account
                </Button>
              )}
            </View>
          </View>
      </ScrollView>
    </View>
  );
}