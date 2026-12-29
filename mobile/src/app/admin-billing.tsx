import { Redirect } from "expo-router";

// Old link: subscriptions now live in the admin Money tab.
export default function RetiredBilling() {
  return <Redirect href={{ pathname: "/admin-money", params: { view: "subscriptions" } }} />;
}
