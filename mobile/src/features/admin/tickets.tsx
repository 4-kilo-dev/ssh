import { useT } from "@/i18n";
import { useState } from "react";
import { View } from "react-native";
import { adminApi, type Ticket } from "@/api/admin";
import { AdminPage, Choices, human, useAdminAction, when } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { DetailHeader, FilterTabs, KeyValue, ListRow, Paragraph, RowGroup, StatusBadge, work } from "@/ui/Work";
import { useOpenDetail, useTickets } from "./data";
import { NothingHere } from "./money";

type TicketFilter = "open" | "in_progress" | "resolved" | "all";

export function TicketsList() {
  const t = useT();
  const list = useTickets();
  const open = useOpenDetail();
  const [filter, setFilter] = useState<TicketFilter>("open");
  const data = list.data ?? [];
  const count = (s: Ticket["status"]) => data.filter((tk) => tk.status === s).length;
  const visible = data.filter((tk) => filter === "all" || tk.status === filter);
  return (
    <AdminPage title={t("s_support_tickets")} query={list} superOnly>
      <View style={work.stack}>
        <FilterTabs<TicketFilter>
          value={filter}
          onChange={setFilter}
          options={[
            { key: "open", label: t("opsOpen"), count: count("open") },
            { key: "in_progress", label: t("v_in_progress"), count: count("in_progress") },
            { key: "resolved", label: t("v_resolved"), count: count("resolved") },
            { key: "all", label: t("allCategories"), count: data.length },
          ]}
        />
        {visible.length ? (
          <RowGroup>
            {visible.map((tk) => (
              <ListRow
                key={tk.id}
                title={tk.subject}
                subtitle={tk.message}
                badge={<StatusBadge status={tk.status} />}
                meta={`${human(tk.category)} · ${when(tk.createdAt)}`}
                onPress={() => open("ticket", tk.id)}
              />
            ))}
          </RowGroup>
        ) : (
          <NothingHere text={filter === "open" ? "No open tickets" : "No tickets with this status"} />
        )}
      </View>
    </AdminPage>
  );
}

export function TicketDetail({ id }: { id: string }) {
  const t = useT();
  const list = useTickets();
  const ticket = list.data?.find((tk) => tk.id === id);
  const action = useAdminAction();
  return (
    <AdminPage title={t("s_ticket")} query={list} superOnly>
      {!ticket ? <Notice tone="warning">{t("s_this_ticket_is_no_longer_in_the_list")}</Notice> : <TicketBody key={`${ticket.id}:${ticket.status}:${ticket.adminNotes}`} ticket={ticket} action={action} />}
    </AdminPage>
  );
}

function TicketBody({ ticket, action }: { ticket: Ticket; action: ReturnType<typeof useAdminAction> }) {
  const t = useT();
  const [status, setStatus] = useState(ticket.status);
  const [notes, setNotes] = useState(ticket.adminNotes ?? "");
  const changed = status !== ticket.status || notes.trim() !== (ticket.adminNotes ?? "");
  return (
    <>
      <DetailHeader title={ticket.subject} subtitle={`${human(ticket.category)} · ${when(ticket.createdAt)}`} badges={<StatusBadge status={ticket.status} />} />
      {action.feedback}
      <RowGroup title={t("message")}>
        <Paragraph>{ticket.message}</Paragraph>
      </RowGroup>
      <RowGroup title={t("s_from")}>
        <KeyValue label={t("s_account_id")} value={ticket.authorId} mono />
      </RowGroup>
      <View style={work.stack}>
        <Choices label={t("status")} value={status} values={["open", "in_progress", "resolved"] as const} onChange={setStatus} />
        <Field label={t("s_internal_notes")} value={notes} onChangeText={setNotes} multiline hint={t("s_only_the_admin_team_sees_these")} />
        <View style={layout.row}>
          <Button
            title={t("s_save_ticket")}
            style={layout.flex}
            loading={action.busy}
            disabled={!changed}
            onPress={() => void action.run(() => adminApi.updateTicket(ticket.id, status, notes.trim()), "Ticket saved.")}
          />
        </View>
      </View>
    </>
  );
}
