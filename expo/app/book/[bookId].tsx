import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BookCover } from "@/components/BookCover";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { HeaderActions } from "@/components/native/HeaderActions";
import { ApiError, getBook, listChapters, type GetBookOutput, type ListChaptersOutput } from "@/lib/api.gen";
import { useSession } from "@/lib/supabase-auth";
import { space, useThemeColors } from "@/lib/theme";

type Book = GetBookOutput["book"];
type Chapter = ListChaptersOutput["chapters"][number];

export default function BookScreen() {
  const params = useLocalSearchParams();
  const bookId = typeof params.bookId === "string" ? params.bookId : "";
  const router = useRouter();
  const { session, loading: sessionLoading } = useSession();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const [book, setBook] = useState<Book | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [total, setTotal] = useState(0);
  const [nextAfter, setNextAfter] = useState<number | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionLoading && !session) router.replace("/");
  }, [router, session, sessionLoading]);

  const load = useCallback(async () => {
    if (!bookId || !session) return;
    setError(null);
    setRefreshing(true);
    try {
      const [bookResult, chapterResult] = await Promise.all([
        getBook({ bookId }),
        listChapters({ bookId, pageSize: 60 }),
      ]);
      setBook(bookResult.book);
      setChapters(chapterResult.chapters);
      setTotal(chapterResult.total);
      setNextAfter(chapterResult.nextAfter);
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 404 ? "This book is no longer on your shelf." : "Couldn’t open this book. Check your connection and try again.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [bookId, session]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const loadMore = useCallback(async () => {
    if (!bookId || !session || typeof nextAfter !== "number" || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await listChapters({ bookId, after: nextAfter, pageSize: 60 });
      setChapters((current) => {
        const ids = new Set(current.map((chapter) => chapter.id));
        return [...current, ...page.chapters.filter((chapter) => !ids.has(chapter.id))];
      });
      setNextAfter(page.nextAfter);
      setTotal(page.total);
    } catch {
      setError("Couldn’t load the next chapters. Try again.");
    } finally {
      setLoadingMore(false);
    }
  }, [bookId, loadingMore, nextAfter, session]);

  const bookHeader = book ? (
    <View className="pb-8">
      <View className="flex-row items-start gap-5">
        <BookCover uri={book.coverUrl} width={110} height={156} />
        <View className="min-w-0 flex-1">
          <Text className="text-[27px] leading-[34px] text-foreground" style={{ fontFamily: Platform.OS === "android" ? "serif" : "Georgia" }}>{book.title}</Text>
          <Text className="mt-2 text-[15px] text-muted-foreground">{book.author}</Text>
          {book.series ? <Text className="mt-1 text-[13px] text-muted-foreground">{book.series}{book.volume ? ` · Volume ${book.volume}` : ""}</Text> : null}
          <View className="mt-5 h-[4px] overflow-hidden rounded-full bg-secondary">
            <View className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, book.progress))}%` }} />
          </View>
          <Text className="mt-2 text-[13px] text-muted-foreground">{Math.max(0, Math.min(100, book.progress))}% read</Text>
        </View>
      </View>
      {book.description ? <Text className="mt-6 text-[15px] leading-6 text-muted-foreground">{book.description}</Text> : null}
      <Button
        className="mt-6 min-h-[52px]"
        disabled={total === 0}
        onPress={() => router.push({ pathname: "/read/[bookId]", params: { bookId } })}
      >
        {book.lastReadAt ? "Continue reading" : "Start reading"}
      </Button>
      <View className="mt-8 flex-row items-baseline justify-between">
        <Text className="text-[20px] font-semibold text-foreground">Chapters</Text>
        <Text className="text-[13px] text-muted-foreground">{total.toLocaleString()}</Text>
      </View>
    </View>
  ) : loading ? (
    <View className="pb-8">
      <View className="h-[156px] rounded-hero bg-muted" />
      <View className="mt-8 h-[52px] rounded-control bg-muted" />
      <View className="mt-8 h-6 w-40 rounded-control bg-muted" />
    </View>
  ) : undefined;

  const listEmpty = loading ? (
    <View className="gap-4">
      {[0, 1, 2, 3].map((item) => <View key={item} className="h-[62px] rounded-card bg-muted" />)}
    </View>
  ) : error && !book ? (
    <View className="items-center py-10">
      <Text className="text-center text-base text-muted-foreground">{error}</Text>
      <Button variant="tinted" className="mt-4" onPress={() => void load()}>Try again</Button>
    </View>
  ) : total === 0 ? (
    <Text className="py-10 text-center text-base text-muted-foreground">No chapters have been added to this book yet.</Text>
  ) : <View className="h-3" />;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: true, headerLargeTitleEnabled: true, title: book?.title ?? "Book" }} />
      <HeaderActions actions={[{ icon: "person.circle", label: "Account", onPress: () => router.push("/account") }]} />
      {error && book ? (
        <Pressable accessibilityRole="button" className="px-margin pb-2 active:opacity-70" onPress={() => void load()}>
          <Text className="text-sm text-destructive">{error}</Text>
        </Pressable>
      ) : null}
      <FlatList
        data={chapters}
        keyExtractor={(chapter) => chapter.id}
        renderItem={({ item }) => <ChapterRow chapter={item} onPress={() => router.push({ pathname: "/read/[bookId]", params: { bookId, n: String(item.n) } })} />}
        ListHeaderComponent={bookHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={{ marginVertical: space.group }} /> : undefined}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.primary} colors={[colors.primary]} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: space.margin, paddingTop: space.inset, paddingBottom: insets.bottom + space.pause }}
      />
    </View>
  );
}

function ChapterRow({ chapter, onPress }: { chapter: Chapter; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Chapter ${chapter.n}: ${chapter.title}${chapter.read ? ", read" : ""}`}
      onPress={onPress}
      className="min-h-[64px] flex-row items-center gap-4 border-b border-border py-3 active:bg-secondary"
    >
      <Text className="w-12 text-[13px] font-medium tabular-nums text-muted-foreground">{chapter.n}</Text>
      <View className="min-w-0 flex-1">
        <Text className="text-[16px] leading-6 text-foreground">{chapter.title}</Text>
        <Text className="mt-1 text-[12px] text-muted-foreground">
          {chapter.words.toLocaleString()} words{chapter.read ? " · Read" : ""}{chapter.flagged ? " · Check length" : ""}
        </Text>
      </View>
    </Pressable>
  );
}