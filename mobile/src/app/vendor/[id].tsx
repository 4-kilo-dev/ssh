import { Questions } from "@/features/Questions";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useVendor } from "@/api/queries";
import { VendorBadges } from "@/features/VendorCard";
import { SaveButton } from "@/features/SaveButton";
import { useAfterSignIn } from "@/features/useAfterSignIn";
import { etb } from "@/api/customer";
import { absoluteUrl } from "@/config";
import { useT } from "@/i18n";
import { colors, space } from "@/theme";
import { Button } from "@/ui/Button";
import { BottomBar, Card, InfoRow, layout } from "@/ui/Layout";
import { RemoteImage } from "@/ui/Remote";
import { ErrorView, LoadingView } from "@/ui/States";
import { Text } from "@/ui/Text";
import { vendorImage } from "@/utils/images";
import { callPhone, openTelegram, openWebsite } from "@/utils/links";
import { formatPhone } from "@/utils/phone";

export default function VendorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const { width } = useWindowDimensions();
  const vendorQ = useVendor(id);
  const router = useRouter();
  const inquire = useAfterSignIn(() =>
    router.push({ pathname: "/vendor-inquiry/new", params: { vendorId: id } }),
  );

  if (vendorQ.isPending) return <LoadingView />;
  if (vendorQ.isError || !vendorQ.data)
    return <ErrorView error={vendorQ.error} onRetry={() => vendorQ.refetch()} />;

  const v = vendorQ.data;

  return (
    <View style={layout.screen}>
      <Stack.Screen options={{ title: v.name }} />
      <ScrollView contentContainerStyle={layout.scrollContent}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {(v.media?.length ? v.media.map(absoluteUrl) : [vendorImage(v)]).map((uri, i) => (
            <RemoteImage key={`${uri}-${i}`} uri={uri} style={{ width, height: width * 0.56 }} />
          ))}
        </ScrollView>
        <View style={styles.body}>
          <VendorBadges vendor={v} />
          <Text variant="title">{v.name}</Text>
          <Questions key={id} kind="vendor" id={id} />
          <SaveButton type="vendor" id={id} />
          <Text color={colors.muted}>{[v.category, v.area].filter(Boolean).join(" · ")}</Text>

          <Card style={styles.card}>
            {v.startingPriceEtb != null ? (
              <InfoRow icon="cash-outline" label={t("s_starting_price")} value={etb(v.startingPriceEtb)} />
            ) : null}
            {v.priceRange ? (
              <InfoRow icon="pricetag-outline" label={t("priceRange")} value={v.priceRange} />
            ) : null}
            {v.area ? <InfoRow icon="location-outline" label={t("area")} value={v.area} /> : null}
            {v.phone ? <InfoRow icon="call-outline" label={t("phone")} value={formatPhone(v.phone)} /> : null}
            {v.email ? <InfoRow icon="mail-outline" label={t("s_email")} value={v.email} /> : null}
            {!v.phone && !v.email ? (
              <InfoRow
                icon="shield-checkmark-outline"
                label={t("status")}
                value={t("contactUnlocks")}
              />
            ) : null}
          </Card>

          {v.description ? (
            <View style={styles.about}>
              <Text variant="heading">{t("about")}</Text>
              <Text>{v.description}</Text>
            </View>
          ) : null}
          {v.services?.length ? (
            <View style={styles.about}>
              <Text variant="heading">{t("s_services")}</Text>
              {v.services.map((service) => (
                <Text key={service}>• {service}</Text>
              ))}
            </View>
          ) : null}
          {v.videos?.length ? (
            <View style={styles.about}>
              <Text variant="heading">{t("s_videos")}</Text>
              {v.videos
                .filter((url) => /^https?:\/\//i.test(url))
                .map((url, i) => (
                  <Button
                    key={url}
                    title={t("watchVideo", { n: i + 1 })}
                    variant="secondary"
                    icon="play-circle-outline"
                    onPress={() => openWebsite(url, t("cannotOpen"))}
                  />
                ))}
            </View>
          ) : null}
          {v.phone ? (
            <View style={styles.about}>
              <Button
                title={t("telegram")}
                icon="paper-plane-outline"
                variant="secondary"
                onPress={() => openTelegram(v.phone!, t("cannotOpen"))}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <BottomBar>
        <Button title={t("s_send_inquiry")} icon="chatbubble-outline" onPress={inquire} style={layout.flex} />
        {v.phone ? (
          <Button
            title={t("call")}
            icon="call"
            variant="secondary"
            onPress={() => callPhone(v.phone!, t("cannotOpen"))}
          />
        ) : null}
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.sm },
  card: { marginTop: space.md },
  about: { marginTop: space.lg, gap: space.sm },
});
