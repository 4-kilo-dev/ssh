import { useT } from "@/i18n";
import { Photos } from "@/features/Photos";
import { useState } from "react";
import { View } from "react-native";
import type { Vendor } from "@/api/types";
import type { VendorProfileInput } from "@/api/partner";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice } from "@/ui/Layout";
import { SectionTitle, work } from "@/ui/Work";
import { space } from "@/theme";

const lines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);

/** The same rich fields accepted by the existing vendor application and profile APIs. */
export function VendorProfileForm({
  initial,
  busy,
  onSubmit,
}: {
  initial?: Vendor;
  busy: boolean;
  onSubmit: (input: VendorProfileInput) => void;
}) {
  const t = useT();
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [area, setArea] = useState(initial?.area ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [price, setPrice] = useState(initial?.startingPriceEtb?.toString() ?? "");
  const [priceRange, setPriceRange] = useState(initial?.priceRange ?? "");
  const [services, setServices] = useState((initial?.services ?? []).join("\n"));
  const [media, setMedia] = useState((initial?.media ?? []).join("\n"));
  const [videos, setVideos] = useState((initial?.videos ?? []).join("\n"));
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const amount = Number(price);
    if (![name, category, description, area, phone].every((x) => x.trim()) || !lines(services).length) {
      setError(t("s_enter_the_business_name_category_des"));
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError(t("s_enter_a_positive_whole_etb_starting"));
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t("s_enter_a_valid_email_address"));
      return;
    }
    if (
      ![...lines(media), ...lines(videos)].every(
        (url) => !!initial?.media?.includes(url) || /^https:\/\/[^\s]+$/i.test(url),
      )
    ) {
      setError(t("s_use_complete_https_photo_and_video_l"));
      return;
    }
    setError(null);
    onSubmit({
      name: name.trim(),
      category: category.trim(),
      description: description.trim(),
      area: area.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
      startingPriceEtb: amount,
      priceRange: priceRange.trim() || `ETB ${amount.toLocaleString()}+`,
      services: lines(services),
      media: lines(media),
      videos: lines(videos),
    });
  };
  return (
    <View style={{ gap: space.xl }}>
      <View style={work.stack}>
        <SectionTitle>Your business</SectionTitle>
        <Field label={t("listingName")} value={name} onChangeText={setName} maxLength={120} />
        <Field label={t("s_service_category")} value={category} onChangeText={setCategory} placeholder={t("s_photography_catering_decor")} maxLength={80} />
        <Field label={t("s_area_you_serve")} value={area} onChangeText={setArea} placeholder={t("s_e_g_bole_all_of_addis")} maxLength={120} />
        <Field label={t("description")} value={description} onChangeText={setDescription} multiline maxLength={4000} hint={t("s_what_makes_your_work_stand_out")} />
      </View>
      <View style={work.stack}>
        <SectionTitle>Contact</SectionTitle>
        <Field label={t("s_business_phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="09…" />
        <Field label={t("s_email_optional")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      </View>
      <View style={work.stack}>
        <SectionTitle>Prices and services</SectionTitle>
        <Field label={t("s_starting_price_etb")} value={price} onChangeText={setPrice} keyboardType="number-pad" />
        <Field label={t("s_price_range_optional")} value={priceRange} onChangeText={setPriceRange} placeholder={t("s_e_g_etb_20_000_60_000")} />
        <Field label={t("s_services")} value={services} onChangeText={setServices} multiline hint={t("s_one_service_per_line")} />
      </View>
      <View style={work.stack}>
        <SectionTitle>Your work</SectionTitle>
        {initial ? (
          <Photos
            path={"/api/vendors/" + encodeURIComponent(initial.id) + "/media"}
            urls={initial.media ?? []}
            onChange={(urls) => setMedia(urls.join("\n"))}
          />
        ) : null}
        <Field label={t("s_photo_links_optional")} value={media} onChangeText={setMedia} multiline autoCapitalize="none" hint={t("s_one_https_image_link_per_line")} />
        <Field label={t("s_video_links_optional")} value={videos} onChangeText={setVideos} multiline autoCapitalize="none" hint={t("s_one_https_video_link_per_line")} />
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button title={initial ? "Save changes" : "Submit application"} loading={busy} onPress={submit} />
    </View>
  );
}
