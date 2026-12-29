import { Redirect } from "expo-router";

// Old link: payment review now lives in the admin Money tab.
export default function RetiredPayments() {
  return <Redirect href={{ pathname: "/admin-money", params: { view: "payments" } }} />;
}
