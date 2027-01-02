import { Stack, useRouter } from "expo-router";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderActions } from "@/components/native/HeaderActions";
import { Text } from "@/components/ui/Text";
import { useSession } from "@/lib/supabase-auth";
import { space } from "@/lib/theme";

const sections = [
  {
    title: "Your Marginal account",
    body: "When you sign in, Marginal receives the email address and account details supplied by your sign-in provider. Your books, chapter text, reading position, reader preferences, notes, and highlights are stored in Lovable Cloud and linked to your account so they can sync between Marginal on the web and the phone app.",
  },
  {
    title: "What the phone stores",
    body: "The app keeps its sign-in session in the phone’s secure storage. It can also keep a copy of your library and recently opened chapters on this device for faster loading and offline reading. These local copies are cleared when you sign out or delete your account from the app.",
  },
  {
    title: "Sign-in providers",
    body: "Email sign-in is handled by Lovable Cloud. If you choose Google, Google and Lovable Cloud receive the information needed to authenticate you. Marginal does not receive your Google password.",
  },
  {
    title: "Site and app activity",
    body: "The published Marginal website uses Lovable visitor analytics. It records visited pages, where visitors came from, country, browser, operating system, device type, visit duration, page speed, errors, and clicks. We record clicks and other actions for every visitor, unless your browser sends a Global Privacy Control signal. We count basic visit statistics for every visitor: pages visited, time on page, page speed, and errors. This uses no cookies and doesn’t identify you. Lovable’s analytics saves nothing on a visitor’s device and does not keep IP addresses. Detailed analytics is kept for 90 days and daily summaries for one year. Lovable collects this data for us. Lovable’s privacy policy explains how it handles it: https://lovable.dev/privacy. The website also sets a strictly necessary hosting cookie to keep each visit on one version of the site; it holds no information about you and expires within seven days.",
  },
  {
    title: "Your choices",
    body: "You can sign out from Account. Marginal does not automatically delete accounts after one year. To delete your account and its Marginal data, choose Delete account in Account.",
  },
  {
    title: "Publisher and privacy contact",
    body: "Marginal is published by Haru. For privacy questions, email harshil.arora205@gmail.com.",
  },
  {
    title: "Policy scope",
    body: "This in-app notice describes the Marginal phone app and published Marginal website based on the app’s current sign-in, storage, and analytics setup. Privacy requirements differ by country; the owner should review the final policy for the regions where readers are located.",
  },
];

export default function PrivacyScreen() {
  const router = useRouter();
  const { session } = useSession();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: true, headerLargeTitleEnabled: true, title: "Privacy policy" }} />
      {session ? <HeaderActions actions={[{ icon: "person.circle", label: "Account", onPress: () => router.replace("/account") }]} /> : null}
      <FlatList
        data={sections}
        keyExtractor={(item) => item.title}
        renderItem={({ item, index }) => (
          <View className={index === 0 ? "pt-5" : "mt-8"}>
            <Text className="text-[18px] font-semibold text-foreground">{item.title}</Text>
            <Text className="mt-2 text-[15px] leading-6 text-muted-foreground">{item.body}</Text>
          </View>
        )}
        ListFooterComponent={<View style={{ height: insets.bottom + space.pause }} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: space.margin }}
      />
    </View>
  );
}