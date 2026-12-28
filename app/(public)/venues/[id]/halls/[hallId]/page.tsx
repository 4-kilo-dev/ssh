"use client";

import { useParams } from "next/navigation";
import { HallDetails } from "@/components/CoreFlow";

export default function HallDetailPage() {
  const params = useParams();
  const id = Array.isArray(params.id) ? params.id[0] : (params.id as string);
  const hallId = Array.isArray(params.hallId) ? params.hallId[0] : (params.hallId as string);
  return <HallDetails venueId={id} hallId={hallId} />;
}
