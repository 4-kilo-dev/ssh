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
  const list = useTickets();
  const open = useOpenDetail();
  const [filter, setFilter] = useState<TicketFilter>("open");
  const data = list.data ?? [];
  const count = (s: Ticket["status"]) => data.filter((t) => t.status === s).length;
  const visible = data.filter((t) => filter === "all" || t.status === filter);
  return (
    <AdminPage title="Support tickets" query={list} superOnly>
      <View style={work.stack}>
        <FilterTabs<TicketFilter>
          value={filter}
          onChange={setFilter}
          options={[
            { key: "open", label: "Open", count: count("open") },
            { key: "in_progress", label: "In progress", count: count("in_progress") },
            { key: "resolved", label: "Resolved", count: count("resolved") },
            { key: "all", label: "All", count: data.length },
          ]}
        />
        {visible.length ? (
          <RowGroup>
            {visible.map((t) => (
              <ListRow
                key={t.id}
                title={t.subject}
                subtitle={t.message}
                badge={<StatusBadge status={t.status} />}
                meta={`${human(t.category)} · ${when(t.createdAt)}`}
                onPress={() => open("ticket", t.id)}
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
  const list = useTickets();
  const ticket = list.data?.find((t) => t.id === id);
  const action = useAdminAction();
  return (
    <AdminPage title="Ticket" query={list} superOnly>
      {!ticket ? <Notice tone="warning">This ticket is no longer in the list.</Notice> : <TicketBody key={`${ticket.id}:${ticket.status}:${ticket.adminNotes}`} ticket={ticket} action={action} />}
    </AdminPage>
  );
}

function TicketBody({ ticket, action }: { ticket: Ticket; action: ReturnType<typeof useAdminAction> }) {
  const [status, setStatus] = useState(ticket.status);
  const [notes, setNotes] = useState(ticket.adminNotes ?? "");
  const changed = status !== ticket.status || notes.trim() !== (ticket.adminNotes ?? "");
  return (
    <>
      <DetailHeader title={ticket.subject} subtitle={`${human(ticket.category)} · ${when(ticket.createdAt)}`} badges={<StatusBadge status={ticket.status} />} />
      {action.feedback}
      <RowGroup title="Message">
        <Paragraph>{ticket.message}</Paragraph>
      </RowGroup>
      <RowGroup title="From">
        <KeyValue label="Account ID" value={ticket.authorId} mono />
      </RowGroup>
      <View style={work.stack}>
        <Choices label="Status" value={status} values={["open", "in_progress", "resolved"] as const} onChange={setStatus} />
        <Field label="Internal notes" value={notes} onChangeText={setNotes} multiline hint="Only the admin team sees these" />
        <View style={layout.row}>
          <Button
            title="Save ticket"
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
