import { Stack } from "expo-router";
import { ScrollView } from "react-native";
import { useLocale } from "@/i18n";
import { Card, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
const content = {
  terms_en:
    "Addis Gathering connects event hosts in Addis Ababa with verified venues and event service vendors. Confirmed reservations and deposit rules follow each venue's published terms.",

  terms_am: "አዲስ ጋዘሪንግ በአዲስ አበባ ውስጥ የዝግጅት ቦታዎችን እና አገልግሎት ሰጪዎችን ያገናኛል።",

  privacy_en:
    "Addis Gathering stores only the account, booking, and inquiry details required to operate your event reservations and vendor communications.",

  privacy_am: "አዲስ ጋዘሪንግ የመለያ፣ የቦታ ማስያዝ እና የመልዕክት መረጃዎን ለአገልግሎቱ ብቻ ይጠቀማል።",
};
export default function Information() {
  const { locale } = useLocale();
  return (
    <ScrollView style={layout.screen} contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 60 }}>
      <Stack.Screen options={{ title: "Help & policies" }} />
      <Card>
        <Text variant="heading">How do venue bookings work?</Text>
        <Text>
          Choose a venue, space, and date to send a booking request. Sending a request does not hold the date.
          Your hall is held once the venue accepts and your required deposit is verified.
        </Text>
      </Card>
      <Card>
        <Text variant="heading">How do vendor inquiries work?</Text>
        <Text>
          Browse photographers, caterers, decorators, and other service providers in Addis Ababa and send an
          inquiry directly to receive quotes and availability.
        </Text>
      </Card>
      <Card>
        <Text variant="heading">Terms</Text>
        <Text>{content[`terms_${locale}`]}</Text>
      </Card>
      <Card>
        <Text variant="heading">Privacy</Text>
        <Text>{content[`privacy_${locale}`]}</Text>
      </Card>
    </ScrollView>
  );
}
