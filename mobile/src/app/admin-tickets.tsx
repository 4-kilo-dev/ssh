import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type Ticket } from "@/api/admin";
import { AdminPage, adminKeys, adminStyles, Choices, Detail, human, useAdminAction, useSuperAdmin, when } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

function TicketCard({ ticket }: { ticket: Ticket }) {
  const [open, setOpen] = useState(false); const [notes, setNotes] = useState(ticket.adminNotes ?? ""); const [status, setStatus] = useState(ticket.status);
  const action = useAdminAction();
  return <Card style={adminStyles.card}><Text variant="heading">{ticket.subject}</Text><Text variant="caption">{human(ticket.category)} · {human(ticket.status)} · {when(ticket.createdAt)}</Text>
    <Button title={open ? "Close details" : "Review ticket"} variant="secondary" compact onPress={() => setOpen(!open)} />
    {open ? <><Detail label="Message" value={ticket.message} /><Detail label="Author account" value={ticket.authorId} /><Choices label="Status" value={status} values={["open", "in_progress", "resolved"]} onChange={setStatus} /><Field label="Admin notes" value={notes} onChangeText={setNotes} multiline />{action.feedback}<Button title="Save ticket" loading={action.busy} onPress={() => void action.run(() => adminApi.updateTicket(ticket.id, status, notes.trim()))} /></> : null}
  </Card>;
}
export default function AdminTickets() {
  const superAdmin = useSuperAdmin(); const [filter, setFilter] = useState("all");
  const list = useQuery({ queryKey: adminKeys("tickets", filter), queryFn: () => adminApi.tickets(filter === "all" ? undefined : filter), enabled: superAdmin });
  return <AdminPage title="Support tickets" query={list} superOnly><Choices label="Ticket status" value={filter} values={["all", "open", "in_progress", "resolved"]} onChange={setFilter} />{list.data?.length ? list.data.map(ticket => <TicketCard key={`${ticket.id}:${ticket.status}:${ticket.adminNotes}`} ticket={ticket} />) : <Notice>No tickets match this status.</Notice>}</AdminPage>;
}
