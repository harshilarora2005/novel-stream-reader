import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  type FlatListInstance,
  type ListViewToken,
  Platform,
  Pressable,
  View,
  type ViewInstance,
} from "react-native";

import { HeaderActions } from "@/components/native/HeaderActions";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ApiError, getBook, getChapter, listBooks, listChapters, saveReadingPosition, type GetBookOutput, type GetChapterOutput, type ListBooksOutput } from "@/lib/api.gen";
import { apiFetch } from "@/lib/lovable-api";
import {
  paragraphIndexForPosition,
  parseSavedReadingPosition,
  paragraphText,
  positionForParagraphLocation,
  positionForParagraphIndex,
  resolveReadingPosition,
  type SavedReadingPosition,
} from "@/lib/reader-position";
import { useSession } from "@/lib/supabase-auth";
import { space } from "@/lib/theme";

type Book = GetBookOutput["book"];
type Chapter = GetChapterOutput["chapter"];
type Paragraph = { id: string; text?: string; imageUri?: string; alt?: string };

export default function ReaderScreen() {
  const params = useLocalSearchParams();
  const bookId = typeof params.bookId === "string" ? params.bookId : "";
  const requestedN = typeof params.n === "string" && /^-?\d+$/.test(params.n) ? Number(params.n) : undefined;
  const router = useRouter();
  const { session, loading: sessionLoading } = useSession();
  const insets = useSafeAreaInsets();
  const userId = session?.user.id ?? "";
  const [book, setBook] = useState<Book | null>(null);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [paragraphs, setParagraphs] = useState<Paragraph[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [fontSize, setFontSize] = useState(20);
  const [fontPreferenceReady, setFontPreferenceReady] = useState(false);
  const listRef = useRef<FlatListInstance>(null);
  const viewportRef = useRef<ViewInstance>(null);
  const rowRefs = useRef(new Map<number, ViewInstance>());
  const activeParagraphIndex = useRef(0);
  const bookRef = useRef<Book | null>(null);
  const chapterRef = useRef<Chapter | null>(null);
  const currentPosition = useRef(0);
  const lastTimestamp = useRef(0);
  const loadSequence = useRef(0);
  const positionReadyRef = useRef(false);
  const pendingRestore = useRef<number | null>(null);
  const restoreScheduled = useRef(false);
  const restoreAttempts = useRef(0);
  const restoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paragraphCount = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  paragraphCount.current = paragraphs.length;
  const viewabilityCallback = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.reduce<number | null>((index, token) => {
      if (!token.isViewable || typeof token.index !== "number") return index;
      return index === null ? token.index : Math.min(index, token.index);
    }, null);
    if (first !== null) {
      activeParagraphIndex.current = first;
      currentPosition.current = positionForParagraphIndex(first, paragraphCount.current);
    }
    const target = pendingRestore.current === null ? null : paragraphIndexForPosition(pendingRestore.current, paragraphCount.current);
    if (target !== null && viewableItems.some((token) => token.isViewable && token.index === target)) {
      currentPosition.current = pendingRestore.current ?? 0;
      pendingRestore.current = null;
      restoreAttempts.current = 0;
      positionReadyRef.current = true;
    }
  });
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 5 }).current;

  useEffect(() => {
    if (!sessionLoading && !session) router.replace("/");
  }, [router, session, sessionLoading]);

  useEffect(() => {
    if (!userId) return;
    AsyncStorage.getItem(`marginal-reader-font:${userId}`).then((stored) => {
      const size = Number(stored);
      if (Number.isFinite(size) && size >= 16 && size <= 30) setFontSize(size);
    }).catch(() => undefined).finally(() => setFontPreferenceReady(true));
  }, [userId]);

  useEffect(() => {
    if (!userId || !fontPreferenceReady) return;
    void AsyncStorage.setItem(`marginal-reader-font:${userId}`, String(fontSize)).catch(() => undefined);
  }, [fontPreferenceReady, fontSize, userId]);

  const persistPosition = useCallback(async (background = false) => {
    const currentBook = bookRef.current;
    const currentChapter = chapterRef.current;
    if (!currentBook || !currentChapter || !positionReadyRef.current || currentChapter.n < 1) return;
    const t = Math.max(Date.now(), lastTimestamp.current + 1);
    lastTimestamp.current = t;
    const record: SavedReadingPosition = {
      bookId: currentBook.id,
      n: currentChapter.n,
      pos: Math.min(1, Math.max(0, currentPosition.current)),
      t,
    };
    const localKey = `marginal-pos:${currentBook.slug}`;
    await AsyncStorage.setItem(localKey, JSON.stringify(record)).catch(() => undefined);
    if (background) {
      try {
        await apiFetch("/api/reading-position", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record),
          keepalive: true,
        });
      } catch {
        // The device copy remains available and a later scroll can sync it again.
      }
      return;
    }
    try {
      await saveReadingPosition(record);
    } catch {
      // Local position is durable; the next foreground visit retries through the typed API.
    }
  }, []);

  const persistRef = useRef(persistPosition);
  persistRef.current = persistPosition;

  const attemptRestore = useCallback(() => {
    if (pendingRestore.current === null || restoreScheduled.current || paragraphCount.current === 0) return;
    restoreScheduled.current = true;
    requestAnimationFrame(() => {
      const pos = pendingRestore.current ?? 0;
      const index = paragraphIndexForPosition(pos, paragraphCount.current);
      restoreScheduled.current = false;
      if (index === 0) {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
        currentPosition.current = 0;
        pendingRestore.current = null;
        positionReadyRef.current = true;
        return;
      }
      restoreAttempts.current += 1;
      listRef.current?.scrollToIndex({ index, viewPosition: 0, animated: false });
    });
  }, []);

  const load = useCallback(async () => {
    if (!bookId || !session) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError(null);
    setOffline(false);
    positionReadyRef.current = false;
    pendingRestore.current = null;
    restoreAttempts.current = 0;
    try {
      let nextBook: Book | null = null;
      try {
        nextBook = (await getBook({ bookId })).book;
        await AsyncStorage.setItem(`marginal-book:${userId}:${bookId}`, JSON.stringify(nextBook)).catch(() => undefined);
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 404) throw reason;
        const [cachedBook, cachedLibrary] = await Promise.all([
          AsyncStorage.getItem(`marginal-book:${userId}:${bookId}`),
          AsyncStorage.getItem(`marginal-library:${userId}`),
        ]);
        if (cachedBook) {
          nextBook = JSON.parse(cachedBook) as Book;
        } else if (cachedLibrary) {
          const parsed = JSON.parse(cachedLibrary) as ListBooksOutput;
          const match = parsed.books.find((item) => item.id === bookId);
          if (match) nextBook = match;
        }
        if (!nextBook) throw new Error("offline");
        setOffline(true);
      }
      if (sequence !== loadSequence.current || !nextBook) return;
      setBook(nextBook);
      bookRef.current = nextBook;

      const localRaw = await AsyncStorage.getItem(`marginal-pos:${nextBook.slug}`).catch(() => null);
      const localPosition = parseSavedReadingPosition(localRaw, nextBook.id);
      const chosen = resolveReadingPosition(nextBook, localPosition, requestedN);
      let nextChapter: Chapter | null = null;
      try {
        nextChapter = (await getChapter({ bookId, n: chosen.n })).chapter;
        await AsyncStorage.setItem(`marginal-chapter:${userId}:${bookId}:${chosen.n}`, JSON.stringify(nextChapter)).catch(() => undefined);
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 404) {
          const firstPage = await listChapters({ bookId, pageSize: 60 });
          const fallback = firstPage.chapters.find((item) => item.n >= 1);
          if (fallback) nextChapter = (await getChapter({ bookId, n: fallback.n })).chapter;
        } else {
          const cached = await AsyncStorage.getItem(`marginal-chapter:${userId}:${bookId}:${chosen.n}`).catch(() => null);
          if (cached) {
            nextChapter = JSON.parse(cached) as Chapter;
            setOffline(true);
          }
        }
        if (!nextChapter) throw reason;
      }
      if (sequence !== loadSequence.current || !nextChapter) return;
      setLoading(false);
      setChapter(nextChapter);
      chapterRef.current = nextChapter;
      currentPosition.current = chosen.n === nextChapter.n ? chosen.pos : 0;
      lastTimestamp.current = Math.max(chosen.t, localPosition?.t ?? 0, nextBook.lastReadAt ? Date.parse(nextBook.lastReadAt) || 0 : 0);
      pendingRestore.current = currentPosition.current;
      setParagraphs(paragraphText(nextChapter.content, nextChapter.contentHtml).map((block, index) => ({
        id: `${nextChapter.id}:${block.id ?? index}`,
        text: block.text,
        imageUri: block.imageUri,
        alt: block.alt,
      })));
    } catch (reason) {
      if (sequence !== loadSequence.current) return;
      setError(reason instanceof ApiError && reason.status === 401 ? "Sign in again to continue reading." : "Couldn’t open this chapter. Check your connection and try again.");
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [bookId, requestedN, session, userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        loadSequence.current += 1;
        if (saveTimer.current) clearTimeout(saveTimer.current);
        void persistRef.current(true);
      };
    }, [load]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") void persistRef.current(true);
    });
    return () => subscription.remove();
  }, []);

  const onScroll = () => {
    if (!positionReadyRef.current) return;
    requestAnimationFrame(() => {
      const paragraphIndex = activeParagraphIndex.current;
      const row = rowRefs.current.get(paragraphIndex);
      if (!row || !viewportRef.current || paragraphCount.current === 0) return;
      viewportRef.current.measureInWindow((_x, viewportTop, _width, viewportHeight) => {
        row.measureInWindow((_rowX, rowTop, _rowWidth, rowHeight) => {
          const readingLine = viewportTop + viewportHeight * 0.15;
          const within = rowHeight > 0 ? (readingLine - rowTop) / rowHeight : 0;
          currentPosition.current = positionForParagraphLocation(paragraphIndex, within, paragraphCount.current);
        });
      });
    });
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void persistRef.current(false), 900);
  };

  const onChapter = (target: number | null) => {
    if (!target || target < 1) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    void persistRef.current(true);
    router.replace({ pathname: "/read/[bookId]", params: { bookId, n: String(target) } });
  };

  const header = chapter ? (
    <View className="pb-6">
      <Text className="text-[13px] font-medium uppercase tracking-[1.4px] text-primary">Chapter {chapter.n}</Text>
      <Text className="mt-3 text-[28px] leading-[36px] text-foreground" style={{ fontFamily: Platform.OS === "android" ? "serif" : "Georgia" }}>
        {chapter.title}
      </Text>
      <View className="mt-5 flex-row items-center gap-2">
        <Text className="mr-1 text-[13px] text-muted-foreground">Text size</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Smaller reading text" className="min-h-[44px] min-w-[48px] items-center justify-center rounded-control bg-secondary active:opacity-70" onPress={() => setFontSize((size) => Math.max(16, size - 1))}>
          <Text className="text-[15px] font-semibold text-secondary-foreground">A−</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Larger reading text" className="min-h-[44px] min-w-[48px] items-center justify-center rounded-control bg-secondary active:opacity-70" onPress={() => setFontSize((size) => Math.min(30, size + 1))}>
          <Text className="text-[17px] font-semibold text-secondary-foreground">A+</Text>
        </Pressable>
      </View>
      {offline ? <Text className="mt-3 text-[13px] text-muted-foreground">Saved on this phone · updates will sync when you’re back online</Text> : null}
      <View className="mt-7 h-hairline bg-border" />
    </View>
  ) : undefined;

  const footer = chapter ? (
    <View className="pb-8 pt-10">
      <Text className="mb-4 text-center text-[14px] text-muted-foreground">
        {chapter.nextN ? "Chapter finished" : "The last chapter for now"}
      </Text>
      {chapter.nextN ? (
        <Button className="min-h-[52px]" onPress={() => onChapter(chapter.nextN)}>Next chapter</Button>
      ) : (
        <Button variant="tinted" className="min-h-[52px]" onPress={() => router.push({ pathname: "/book/[bookId]", params: { bookId } })}>Back to book</Button>
      )}
      {chapter.previousN ? (
        <Pressable accessibilityRole="button" className="mt-3 min-h-[44px] items-center justify-center active:opacity-70" onPress={() => onChapter(chapter.previousN)}>
          <Text className="text-[14px] text-muted-foreground">Previous chapter</Text>
        </Pressable>
      ) : null}
    </View>
  ) : undefined;

  const empty = loading ? (
    <View className="gap-4">
      {[0, 1, 2, 3].map((item) => <View key={item} className="h-7 rounded-control bg-muted" />)}
    </View>
  ) : error ? (
    <View className="items-center py-12">
      <Text className="text-center text-base leading-6 text-muted-foreground">{error}</Text>
      <Button variant="tinted" className="mt-4" onPress={() => void load()}>Try again</Button>
    </View>
  ) : <Text className="py-10 text-center text-base text-muted-foreground">This chapter has no readable text.</Text>;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: true, headerLargeTitleEnabled: false, title: book?.title ?? "Reading" }} />
      <HeaderActions actions={[{ icon: "list.bullet", label: "Chapters", onPress: () => router.push({ pathname: "/book/[bookId]", params: { bookId } }) }]} />
      <View ref={viewportRef} collapsable={false} className="flex-1">
        <FlatList
          key={chapter ? `${bookId}:${chapter.n}` : `${bookId}:loading`}
          ref={listRef}
          data={paragraphs}
          extraData={fontSize}
          keyExtractor={(paragraph) => paragraph.id}
          renderItem={({ item, index }) => (
            <View
              ref={(node) => {
                if (node) rowRefs.current.set(index, node);
                else rowRefs.current.delete(index);
              }}
              collapsable={false}
            >
              {item.imageUri ? (
                <Image
                  source={{ uri: item.imageUri }}
                  contentFit="contain"
                  accessibilityLabel={item.alt ?? "Book illustration"}
                  style={{ width: "100%", height: 320, marginBottom: space.group }}
                />
              ) : (
                <Text
                  className="mb-6 text-foreground"
                  style={{ fontFamily: Platform.OS === "android" ? "serif" : "Georgia", fontSize, lineHeight: Math.round(fontSize * 1.65) }}
                >
                  {item.text}
                </Text>
              )}
            </View>
          )}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ListEmptyComponent={empty}
          onLayout={attemptRestore}
          onContentSizeChange={attemptRestore}
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
            if (restoreAttempts.current < 8) {
              if (restoreTimer.current) clearTimeout(restoreTimer.current);
              restoreTimer.current = setTimeout(() => attemptRestore(), 120);
            } else {
              pendingRestore.current = null;
              positionReadyRef.current = true;
            }
          }}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={viewabilityCallback.current}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onScrollEndDrag={() => {
            if (positionReadyRef.current) void persistRef.current(false);
          }}
          onMomentumScrollEnd={() => {
            if (positionReadyRef.current) void persistRef.current(false);
          }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ width: "100%", maxWidth: 680, alignSelf: "center", paddingHorizontal: space.margin, paddingTop: space.group, paddingBottom: insets.bottom + space.pause }}
        />
      </View>
    </View>
  );
}