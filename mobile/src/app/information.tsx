import { Stack } from "expo-router";
import { ScrollView } from "react-native";
import { useLocale, useT } from "@/i18n";
import { Card, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
const content = {
  terms_en:
    "AddisVenue connects event hosts in Addis Ababa with verified venues and event service vendors. Confirmed reservations and deposit rules follow each venue's published terms.",

  terms_am: "AddisVenue በአዲስ አበባ ውስጥ የዝግጅት ቦታዎችን እና አገልግሎት ሰጪዎችን ያገናኛል።",

  privacy_en:
    "AddisVenue stores only the account, booking, and inquiry details required to operate your event reservations and vendor communications.",

  privacy_am: "AddisVenue የመለያ፣ የቦታ ማስያዝ እና የመልዕክት መረጃዎን ለአገልግሎቱ ብቻ ይጠቀማል።",
};
export default function Information() {
  const t = useT();
  const { locale } = useLocale();
  return (
    <ScrollView style={layout.screen} contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 60 }}>
      <Stack.Screen options={{ title: t("s_help_policies") }} />
      <Card>
        <Text variant="heading">{t("s_how_do_venue_bookings_work")}</Text>
        <Text>{t("s_choose_a_venue_space_and_date_to_sen")}</Text>
      </Card>
      <Card>
        <Text variant="heading">{t("s_how_do_vendor_inquiries_work")}</Text>
        <Text>{t("s_browse_photographers_caterers_decora")}</Text>
      </Card>
      <Card>
        <Text variant="heading">{t("s_terms")}</Text>
        <Text>{content[`terms_${locale}`]}</Text>
      </Card>
      <Card>
        <Text variant="heading">{t("s_privacy")}</Text>
        <Text>{content[`privacy_${locale}`]}</Text>
      </Card>
    </ScrollView>
  );
}
