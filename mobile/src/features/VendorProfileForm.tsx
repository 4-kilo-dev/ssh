import { Photos } from "@/features/Photos";
import { useState } from "react";
import { View } from "react-native";
import type { Vendor } from "@/api/types";
import type { VendorProfileInput } from "@/api/partner";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice } from "@/ui/Layout";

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
      setError("Enter the business name, category, description, area, phone, and at least one service.");
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError("Enter a positive whole ETB starting price.");
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (
      ![...lines(media), ...lines(videos)].every(
        (url) => !!initial?.media?.includes(url) || /^https:\/\/[^\s]+$/i.test(url),
      )
    ) {
      setError("Use complete HTTPS photo and video links, one per line.");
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
    <View>
      <Field label="Business name" value={name} onChangeText={setName} maxLength={120} />
      <Field
        label="Service category"
        value={category}
        onChangeText={setCategory}
        placeholder="Photography, catering, decor…"
        maxLength={80}
      />
      <Field label="Service area" value={area} onChangeText={setArea} maxLength={120} />
      <Field
        label="Business phone"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        placeholder="+251…"
      />
      <Field
        label="Email (optional)"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Field
        label="Description"
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={4000}
      />
      <Field label="Starting price (ETB)" value={price} onChangeText={setPrice} keyboardType="number-pad" />
      <Field label="Price range (optional)" value={priceRange} onChangeText={setPriceRange} />
      <Field
        label="Services offered"
        value={services}
        onChangeText={setServices}
        multiline
        hint="One service per line"
      />
      {initial ? (
        <Photos
          path={"/api/vendors/" + encodeURIComponent(initial.id) + "/media"}
          urls={initial.media ?? []}
          onChange={(urls) => setMedia(urls.join("\n"))}
        />
      ) : null}
      <Field
        label="Portfolio photo links (optional)"
        value={media}
        onChangeText={setMedia}
        multiline
        autoCapitalize="none"
        hint="One HTTPS image link per line"
      />
      <Field
        label="Video links (optional)"
        value={videos}
        onChangeText={setVideos}
        multiline
        autoCapitalize="none"
        hint="One HTTPS video link per line"
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        title={initial ? "Save business profile" : "Submit application"}
        loading={busy}
        onPress={submit}
      />
    </View>
  );
}
