import { useState } from "react";
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { creditApi, venueApi } from "@/api/endpoints";
import { useMyVenue, usePullRefresh, useVenue } from "@/api/queries";
import { SETTING_ICON } from "@/features/hallSetting";
import { VenueForm } from "@/features/VenueForm";
import { useT } from "@/i18n";
import { colors, radius, space } from "@/theme";
import { Notice, IconButton, TabHeader, layout } from "@/ui/Layout";
import { Badge, ListRow, RowGroup, etb, work } from "@/ui/Work";
import { RemoteImage } from "@/ui/Remote";
import { EmptyState, ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { Text } from "@/ui/Text";
import { venueCover } from "@/utils/images";

/** My venue: status, management links and halls. */
export default function MyVenue() {
  const t = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const venueQ = useMyVenue();
  const venue = venueQ.data ?? null;
  const detailQ = useVenue(venue?.id);
  const creditQ = useQuery({
    queryKey: ["credit-wallet", "venue", venue?.id],
    queryFn: () => creditApi.wallet("venue", venue!.id),
    enabled: Boolean(venue?.id),
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const { refreshing, onRefresh } = usePullRefresh(async () => {
    await Promise.all([venueQ.refetch(), detailQ.refetch()]);
  });

  const create = useMutation({
    mutationFn: venueApi.create,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["venues"] }),
        queryClient.invalidateQueries({ queryKey: ["managedVenues"] }),
      ]);
    },
    onError: (err) => setCreateError(errorMessage(err)),
  });

  const header = (
    <TabHeader
      title={t("myVenueTitle")}
      right={<IconButton icon="person-outline" label={t("meTitle")} onPress={() => router.push("/me")} />}
    />
  );

  if (venueQ.isPending) {
    return (
      <View style={layout.screen}>
        {header}
        <LoadingView />
      </View>
    );
  }
  if (venueQ.isError) {
    return (
      <View style={layout.screen}>
        {header}
        <ErrorView error={venueQ.error} onRetry={() => venueQ.refetch()} />
      </View>
    );
  }

  // First time: create the venue right here.
  if (!venue) {
    return (
      <KeyboardAvoidingView behavior="padding" style={layout.screen}>
        {header}
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Text color={colors.muted} style={styles.intro}>
            {t("setupVenueBody")}
          </Text>
          <VenueForm
            submitLabel={t("createVenue")}
            busy={create.isPending}
            error={createError}
            onSubmit={(input) => {
              setCreateError(null);
              create.mutate(input);
            }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  const halls = detailQ.data?.halls ?? [];
  const wallet = creditQ.data?.wallet;
  const listed = Boolean(wallet?.isCreditListed && wallet.balanceEtb > 0);
  const goHall = (hallId?: string) =>
    router.push({ pathname: "/hall-edit", params: hallId ? { venueId: venue.id, hallId } : { venueId: venue.id } });

  return (
    <View style={layout.screen}>
      {header}
      <ScrollView
        contentContainerStyle={work.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />}
      >
        <View style={styles.venueCard}>
          <RemoteImage uri={venueCover(venue)} style={styles.image} />
          <View style={styles.venueBody}>
            <Text variant="heading">{venue.name}</Text>
            <Text variant="caption">
              {venue.area} · {venue.type}
            </Text>
            {wallet ? (
              <View style={layout.wrap}>
                <Badge text={listed ? t("listingLive") : t("creditHidden")} tone={listed ? "success" : "warning"} />
              </View>
            ) : null}
          </View>
        </View>

        {creditQ.data?.subscriptionLocked ? <Notice tone="danger">{t("subscriptionRenewalRequired")}</Notice> : null}
        {wallet && !listed ? <Notice tone="warning">{t("creditHiddenNotice")}</Notice> : null}

        <RowGroup title={t("manageTitle")}>
          <ListRow icon="create-outline" title={t("editVenue")} onPress={() => router.push({ pathname: "/venue-edit", params: { venueId: venue.id } })} />
          <ListRow icon="eye-outline" title={t("previewVenue")} onPress={() => router.push(`/venue/${venue.id}`)} />
          {venueQ.canManage ? (
            <ListRow
              icon="card-outline"
              title={t("billingAndCredits")}
              value={wallet ? etb(wallet.balanceEtb) : undefined}
              onPress={() => router.push({ pathname: "/partner-finance", params: { partnerType: "venue", partnerId: venue.id } })}
            />
          ) : null}
          <ListRow icon="briefcase-outline" title={t("venueWorkspace")} onPress={() => router.push("/venue-business")} />
          {venueQ.canManage ? (
            <ListRow
              icon="help-circle-outline"
              title={t("customerQuestions")}
              subtitle={t("customerQuestionsHint")}
              onPress={() => router.push({ pathname: "/faq", params: { kind: "venue", id: venue.id } })}
            />
          ) : null}
        </RowGroup>

        {detailQ.isPending ? (
          <LoadingView />
        ) : halls.length === 0 ? (
          <EmptyState icon="business-outline" title={t("noHalls")} body={t("noHallsBody")} actionLabel={t("addHall")} onAction={() => goHall()} />
        ) : (
          <RowGroup title={t("halls")}>
            {halls.map((h) => (
              <ListRow
                key={h.id}
                icon={SETTING_ICON[h.setting]}
                title={h.name}
                subtitle={`${t("guestsCount", { n: h.capacity })} · ${t(`setting_${h.setting}`)}`}
                onPress={() => goHall(h.id)}
              />
            ))}
            <ListRow icon="add" title={t("addHall")} onPress={() => goHall()} />
          </RowGroup>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { padding: space.lg, paddingBottom: space.xxl * 2 },
  intro: { marginBottom: space.lg },
  venueCard: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, overflow: "hidden" },
  image: { width: "100%", aspectRatio: 2 },
  venueBody: { padding: space.lg, gap: space.xs },
});
