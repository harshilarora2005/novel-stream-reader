import { useCallback, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { SvgXml } from "react-native-svg";
import { Image } from "expo-image";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { NativeSignInError, lovable } from "@/integrations/lovable";
import { useSession, signIn, signOut, signUp } from "@/lib/supabase-auth";
import { ApiError, getAppLinks, listBooks, type ListBooksOutput } from "@/lib/api.gen";
import { Button } from "@/components/ui/Button";
import { GlassButton } from "@/components/ui/GlassButton";
import { Text } from "@/components/ui/Text";
import { EmptyState } from "@/components/native/EmptyState";
import { HeaderActions } from "@/components/native/HeaderActions";
import { BookCover } from "@/components/BookCover";
import { clearReaderCache } from "@/lib/reader-cache";
import { useThemeColors, space } from "@/lib/theme";

type Book = ListBooksOutput["books"][number];

const googleMark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;

export default function HomeScreen() {
  const { session, loading } = useSession();
  if (loading) return <HomeSkeleton />;
  if (!session) return <SignInScreen />;
  return <ReadingHome userId={session.user.id} />;
}

function HomeSkeleton() {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: true, headerLargeTitleEnabled: true, title: "Reading" }} />
      <View style={{ paddingHorizontal: space.margin, paddingTop: space.group, paddingBottom: insets.bottom + space.pause }}>
        <View className="h-[174px] rounded-hero bg-muted" />
        <View className="mt-8 h-5 w-32 rounded-control bg-muted" />
        {[0, 1, 2].map((item) => (
          <View key={item} className="mt-5 h-[82px] rounded-card bg-muted" />
        ))}
      </View>
    </View>
  );
}

function SignInScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const onGoogle = async () => {
    setError(null);
    setNote(null);
    try {
      const result = await lovable.auth.signInWithOAuth("google");
      if (result.error instanceof NativeSignInError && result.error.code === "cancelled") return;
      if (result.error) setError("Google sign-in didn’t finish. Please try again.");
    } catch {
      setError("Google sign-in didn’t finish. Please try again.");
    }
  };

  const onEmail = async () => {
    if (busy) return;
    Keyboard.dismiss();
    setError(null);
    setNote(null);
    if (!email.trim()) {
      setError("Enter your email address to continue.");
      return;
    }
    if (password.length < 6) {
      setError("Use a password with at least six characters.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        await signUp(email.trim(), password);
        setNote("If Marginal asks you to confirm your email, check your inbox to finish creating your account.");
      } else {
        await signIn(email.trim(), password);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message.toLowerCase() : "";
      setError(message.includes("invalid login") ? "That email and password didn’t match." : "Couldn’t sign in. Check your details and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: space.margin, paddingTop: insets.top + space.group, paddingBottom: insets.bottom + space.group }}
      >
        <View className="w-full max-w-[500px] self-center">
          <View className="mb-6 flex-row items-center gap-3">
            <Image
              source={require("../assets/marginal-icon.png")}
              contentFit="cover"
              accessible={false}
              style={{ width: 38, height: 38, borderRadius: 10 }}
            />
            <Text className="text-[12px] font-semibold uppercase tracking-[2.4px] text-primary">Marginal</Text>
          </View>
          <Text
            className="text-[34px] leading-[42px] text-foreground"
            style={{ fontFamily: Platform.OS === "android" ? "serif" : "Georgia" }}
          >
            A reading room, not a feed.
          </Text>
          <Text className="mt-3 text-[16px] leading-6 text-muted-foreground">
            Sign in to bring your books and the place you left off with you.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={() => void onGoogle()}
            disabled={busy}
            className="mt-8 min-h-[52px] flex-row items-center justify-center gap-3 rounded-control border active:opacity-80"
            style={{ backgroundColor: colors.googleButtonBg, borderColor: colors.googleButtonBorder }}
          >
            <SvgXml xml={googleMark} width={18} height={18} accessible={false} />
            <Text className="text-[14px] font-semibold" style={{ color: colors.googleButtonText }}>
              Continue with Google
            </Text>
          </Pressable>

          <View className="my-6 flex-row items-center gap-3">
            <View className="h-hairline flex-1 bg-border" />
            <Text className="text-sm text-muted-foreground">or use email</Text>
            <View className="h-hairline flex-1 bg-border" />
          </View>

          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            accessibilityLabel="Email address"
            className="min-h-[52px] rounded-control bg-input px-4 py-3 text-base text-foreground placeholder:text-muted-foreground"
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            secureTextEntry
            textContentType={mode === "signup" ? "newPassword" : "password"}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            autoCapitalize="none"
            returnKeyType="done"
            onSubmitEditing={() => void onEmail()}
            accessibilityLabel="Password"
            className="mt-3 min-h-[52px] rounded-control bg-input px-4 py-3 text-base text-foreground placeholder:text-muted-foreground"
          />

          {error ? <Text accessibilityRole="alert" className="mt-3 text-sm text-destructive">{error}</Text> : null}
          {note ? <Text className="mt-3 text-sm leading-5 text-muted-foreground">{note}</Text> : null}

          <View className="mt-4">
            <GlassButton
              label={busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"}
              onPress={() => void onEmail()}
              prominent
              fullWidth
            />
          </View>

          <Pressable
            accessibilityRole="button"
            className="mt-4 min-h-[44px] items-center justify-center active:opacity-70"
            onPress={() => {
              setMode((current) => current === "signin" ? "signup" : "signin");
              setError(null);
              setNote(null);
            }}
          >
            <Text className="text-[15px] text-primary">
              {mode === "signin" ? "New to Marginal?  Create an account" : "Already have an account?  Sign in"}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" className="mt-5 min-h-[44px] items-center justify-center active:opacity-70" onPress={() => router.push("/privacy")}>
            <Text className="text-sm text-muted-foreground">Privacy policy</Text>
          </Pressable>
          <Text className="mt-4 text-center text-xs leading-5 text-muted-foreground">
            Your Marginal library and reading place sync with the web app.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ReadingHome({ userId }: { userId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const cacheKey = `marginal-library:${userId}`;

  const onSignOut = async () => {
    await clearReaderCache(userId);
    await signOut();
  };

  const load = useCallback(async () => {
    setError(null);
    setRefreshing(true);
    let hasCache = false;
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) {
        const parsed: unknown = JSON.parse(cached);
        if (parsed && typeof parsed === "object" && Array.isArray((parsed as { books?: unknown }).books)) {
          setBooks((parsed as ListBooksOutput).books);
          hasCache = true;
        }
      }
    } catch {
      await AsyncStorage.removeItem(cacheKey).catch(() => undefined);
    }
    try {
      const result = await listBooks();
      setBooks(result.books);
      setOffline(false);
      await AsyncStorage.setItem(cacheKey, JSON.stringify(result));
    } catch (reason) {
      setOffline(hasCache);
      setError(
        hasCache
          ? "You’re offline. Showing the library saved on this phone."
          : reason instanceof ApiError && reason.status === 401
            ? "Please sign in again to open your library."
            : "Couldn’t load your library. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [cacheKey]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const recent = books.find((book) => book.lastReadAt) ?? books[0] ?? null;
  const shelf = recent ? books.filter((book) => book.id !== recent.id) : books;
  const header = recent ? (
    <View className="pb-8">
      <Text className="mb-3 text-[13px] font-semibold uppercase tracking-[1.4px] text-muted-foreground">{recent.lastReadAt ? "Last opened" : "Your next book"}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${recent.title}, ${recent.author}. ${recent.lastReadAt ? "Continue reading" : "Start reading"}.`}
        className="flex-row items-center gap-4 rounded-hero border border-border bg-card p-4 active:bg-secondary"
        onPress={() => router.push({ pathname: "/read/[bookId]", params: { bookId: recent.id } })}
      >
        <BookCover uri={recent.coverUrl} width={88} height={126} />
        <View className="min-w-0 flex-1">
          <Text
            className="text-[26px] leading-[32px] text-foreground"
            style={{ fontFamily: Platform.OS === "android" ? "serif" : "Georgia" }}
          >
            {recent.title}
          </Text>
          <Text className="mt-2 text-[14px] text-muted-foreground" numberOfLines={1}>{recent.author}</Text>
          <View className="mt-4 h-[3px] overflow-hidden rounded-full bg-secondary">
            <View className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, recent.progress))}%` }} />
          </View>
          <Text className="mt-2 text-[13px] text-muted-foreground">Chapter {recent.currentChapter}</Text>
          <Text className="mt-3 text-[15px] font-semibold text-primary">{recent.lastReadAt ? "Continue reading" : "Start reading"}</Text>
        </View>
      </Pressable>
      <View className="mt-7 flex-row items-baseline justify-between">
        <Text className="text-[20px] font-semibold text-foreground">On your shelf</Text>
        <Text className="text-[13px] text-muted-foreground">{books.length} {books.length === 1 ? "book" : "books"}</Text>
      </View>
    </View>
  ) : undefined;

  const empty = loading ? (
    <View className="mt-4 gap-4">
      {[0, 1, 2].map((item) => <View key={item} className="h-[82px] rounded-card bg-muted" />)}
    </View>
  ) : error && !offline ? (
    <View className="items-center py-12">
      <Text className="text-center text-base text-muted-foreground">{error}</Text>
      <Button variant="tinted" className="mt-4" onPress={() => void load()}>Try again</Button>
    </View>
  ) : books.length === 0 ? (
    <EmptyState
      title="Your shelf is waiting"
      description="Books you add to Marginal on the web will appear here."
      action={{ label: "Open your web library", onPress: () => void (async () => {
        try {
          const links = await getAppLinks();
          await WebBrowser.openBrowserAsync(links.libraryUrl);
        } catch {
          setError("Couldn’t open your web library. Check your connection and try again.");
        }
      })() }}
    />
  ) : (
    <View className="h-3" />
  );

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: true, headerLargeTitleEnabled: true, title: "Reading" }} />
      <HeaderActions actions={[
        { icon: "person.circle", label: "Account", onPress: () => router.push("/account") },
        { icon: "rectangle.portrait.and.arrow.right", label: "Sign out", onPress: () => void onSignOut() },
      ]} />
      {error && offline ? (
        <View className="px-margin pb-2">
          <Text className="text-sm text-muted-foreground">{error}</Text>
        </View>
      ) : null}
      <FlatList
        data={shelf}
        keyExtractor={(book) => book.id}
        renderItem={({ item }) => <BookRow book={item} onPress={() => router.push({ pathname: "/book/[bookId]", params: { bookId: item.id } })} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={<View style={{ height: insets.bottom + space.pause }} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: space.margin, paddingTop: space.inset }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.primary} colors={[colors.primary]} />}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

function BookRow({ book, onPress }: { book: Book; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${book.title}, ${book.author}. Open book details.`}
      onPress={onPress}
      className="min-h-[96px] flex-row items-center gap-4 border-b border-border py-3 active:bg-secondary"
    >
      <BookCover uri={book.coverUrl} width={54} height={76} />
      <View className="min-w-0 flex-1 py-1">
        <Text className="text-[17px] font-semibold leading-6 text-foreground">{book.title}</Text>
        <Text className="mt-1 text-[14px] text-muted-foreground" numberOfLines={1}>{book.author}</Text>
        <Text className="mt-1 text-[13px] text-muted-foreground">Chapter {book.currentChapter} · {Math.max(0, Math.min(100, book.progress))}% read</Text>
      </View>
    </Pressable>
  );
}