import {
  Text,
  View,
  FlatList,
  Dimensions,
  Pressable,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRef, useState } from "react";
import Storage from "expo-sqlite/kv-store";

import { SLIDES } from "@/data/constant";
import { makeOnboardingStyle } from "@/styles";
import { AmbientBackground } from "@/components/AmbientBackground";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useStyles } from "@/theme/useTheme";
import { layout } from "@/theme";

const { width } = Dimensions.get("window");

export default function Onboarding() {
  const [page, setPage] = useState(0);
  const listRef = useRef<FlatList>(null);
  const onboardingStyle = useStyles(makeOnboardingStyle);
  const insets = useSafeAreaInsets();

  const finish = () => {
    try {
      Storage.setItemSync("hasSeenOnboarding", "true");
    } catch (e) {
      console.error(e);
    }
    router.replace("/library");
  };

  const goNext = () => {
    if (page === SLIDES.length - 1) {
      finish();
      return;
    }
    listRef.current?.scrollToIndex({ index: page + 1, animated: true });
  };

  const isLast = page === SLIDES.length - 1;

  return (
    <AmbientBackground>
      <SafeAreaView
        style={onboardingStyle.container}
        edges={["top", "left", "right"]}
      >
        <View style={onboardingStyle.skipRow}>
          <Pressable
            style={onboardingStyle.skip}
            onPress={finish}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Skip onboarding"
          >
            <Text style={onboardingStyle.skipLabel}>Skip</Text>
          </Pressable>
        </View>

        <FlatList
          ref={listRef}
          data={SLIDES}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.key}
          onMomentumScrollEnd={(e) => {
            const next = Math.round(e.nativeEvent.contentOffset.x / width);
            setPage(next);
          }}
          renderItem={({ item }) => (
            <View style={[onboardingStyle.slide, { width }]}>
              <Text style={onboardingStyle.title}>{item.title}</Text>
              <Text style={onboardingStyle.body}>{item.body}</Text>
            </View>
          )}
        />

        <View
          style={[
            onboardingStyle.footer,
            { paddingBottom: Math.max(insets.bottom, layout.safeBottomMin) },
          ]}
        >
          <View
            style={onboardingStyle.dots}
            accessible
            accessibilityLabel={`Slide ${page + 1} of ${SLIDES.length}`}
          >
            {SLIDES.map((slide, i) => (
              <View
                key={slide.key}
                style={[
                  onboardingStyle.dot,
                  i === page && onboardingStyle.dotActive,
                ]}
              />
            ))}
          </View>

          <PrimaryButton
            label={isLast ? "Get started" : "Next"}
            style={onboardingStyle.next}
            onPress={goNext}
            accessibilityLabel={isLast ? "Get started" : "Next slide"}
          />
        </View>
      </SafeAreaView>
    </AmbientBackground>
  );
}
