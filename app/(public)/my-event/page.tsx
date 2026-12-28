import { CustomerGate } from "@/components/AuthGate";
import { MyEventDashboard } from "@/components/CoreFlow";


export default function MyEventPage() {
  return (
    <CustomerGate>
      <MyEventDashboard />
    </CustomerGate>
  );
}
