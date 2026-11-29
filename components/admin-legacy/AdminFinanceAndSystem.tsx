"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Activity, CheckCircle2, CircleDollarSign, Download, FileText, Printer, ShieldAlert, Wallet } from "lucide-react";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { mockNotifications, type AdminStaff, type FeeStatement } from "@/lib/mock-data";
import { useDemo, type AuditRecord } from "@/lib/store";
import { categoryLabel, DemoNotice, Field, PageTitle, StatCard, staffRoleLabel, statusValues, useLoading } from "./shared";

export function AdminRevenueModel() {
  const demo = useDemo();
  const { locale } = demo;
  const [mode, setMode] = useState(demo.commissionMode);
  const [commission, setCommission] = useState(String(demo.commissionValue));
  const [overrides] = useState(demo.venueCommissionOverrides);
  const [leadFees, setLeadFees] = useState(demo.leadFeesByCategory);
  const [feeTiming, setFeeTiming] = useState(demo.feeTiming);
  const [selectedVenue, setSelectedVenue] = useState(demo.venues[0]?.id || "");
  const [overrideValue, setOverrideValue] = useState(String(demo.venueCommissionOverrides[demo.venues[0]?.id || ""] ?? ""));
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState("");
  const [adjust, setAdjust] = useState<Record<string, string>>({});
  const [feeQuery, setFeeQuery] = useState("");
  const filteredFees = demo.fees.filter((fee) =>
    `${fee.id} ${fee.vendorId} ${fee.inquiryId}`.toLowerCase().includes(feeQuery.toLowerCase())
  );
  const loading = useLoading();
  const billed = demo.fees.reduce((sum, fee) => sum + fee.amount, 0);
  const collected = demo.fees.filter((fee) => fee.status === "Paid").reduce((sum, fee) => sum + fee.amount, 0);
  const outstanding = demo.fees.filter((fee) => fee.status === "Outstanding").reduce((sum, fee) => sum + fee.amount, 0);

  function save(event: React.FormEvent) {
    event.preventDefault();
    const amount = Number(commission);
    if (!Number.isFinite(amount) || amount < 0 || (mode === "percentage" && amount > 100)) {
      setErrors(t("numberError", locale));
      setStatus("error");
      setMessage(t("errorKeep", locale));
      return;
    }
    if (Object.values(leadFees).some((value) => !Number.isFinite(value) || value < 0)) {
      setErrors(t("numberError", locale));
      setStatus("error");
      setMessage(t("errorKeep", locale));
      return;
    }
    setErrors("");
    setStatus("loading");
    setMessage("");
    setTimeout(() => {
      const nextOverrides = { ...overrides };
      if (selectedVenue && overrideValue !== "") nextOverrides[selectedVenue] = Number(overrideValue);
      demo.saveRevenueModel(mode, amount, nextOverrides, leadFees);
      demo.setFeeTiming(feeTiming);
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 220);
  }

  function feeAction(fee: FeeStatement, next: FeeStatement["status"], amount?: number) {
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) {
      setStatus("error");
      setMessage(t("numberError", locale));
      return;
    }
    setStatus("loading");
    setTimeout(() => {
      demo.setFeeRecord(fee.id, next, amount);
      setStatus("success");
      setMessage(t("auditRecord", locale));
    }, 180);
  }

  return (
    <div className="page-stack">
      <PageTitle title={t("adminRevenueTitle", locale)} description={t("adminRevenueModelHelp", locale)} />
      <DemoNotice />
      <div className="stats-grid">
        <StatCard title={t("revenueBilled", locale)} value={formatETB(billed, locale)} icon={CircleDollarSign} />
        <StatCard title={t("revenueCollected", locale)} value={formatETB(collected, locale)} icon={CheckCircle2} />
        <StatCard title={t("revenueOutstanding", locale)} value={formatETB(outstanding, locale)} icon={Wallet} />
      </div>
      <FormState status={status} locale={locale} message={message}>
        <form className="card revenue-settings-form" onSubmit={save} noValidate>
          <h2>
            {t("commission", locale)} · {t("global", locale)}
          </h2>
          <div className="admin-form-grid">
            <div>
              <label className="label" htmlFor="commission-mode">
                {t("commissionMode", locale)}
              </label>
              <select
                id="commission-mode"
                className="field"
                value={mode}
                onChange={(event) => setMode(event.target.value as typeof mode)}
              >
                <option value="percentage">{t("percentage", locale)}</option>
                <option value="fixed">{t("fixedFee", locale)}</option>
              </select>
            </div>
            <Field label={t("commissionValue", locale)} id="commission-value" type="number" min="0" value={commission} onChange={setCommission} error={errors} />
            <div>
              <label className="label" htmlFor="revenue-fee-timing">
                {t("feeTiming", locale)}
              </label>
              <select
                id="revenue-fee-timing"
                className="field"
                value={feeTiming}
                onChange={(event) => setFeeTiming(event.target.value as typeof feeTiming)}
              >
                <option value="inquiry sent">{t("chargeInquiry", locale)}</option>
                <option value="vendor confirms">{t("chargeVendor", locale)}</option>
                <option value="admin confirms">{t("chargeAdmin", locale)}</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="override-venue">
                {t("perVenue", locale)} · {t("commission", locale)}
              </label>
              <select
                id="override-venue"
                className="field"
                value={selectedVenue}
                onChange={(event) => {
                  setSelectedVenue(event.target.value);
                  setOverrideValue(String(overrides[event.target.value] ?? ""));
                }}
              >
                <option value="">{t("global", locale)}</option>
                {demo.venues.map((venue, index) => (
                  <option key={`${venue.id}-${index}`} value={venue.id}>
                    {venue.name}
                  </option>
                ))}
              </select>
              <input
                className="field mt-2"
                type="number"
                min="0"
                aria-label={t("venueCommissionOverride", locale)}
                value={overrideValue}
                onChange={(event) => setOverrideValue(event.target.value)}
                placeholder={t("useGlobal", locale)}
              />
            </div>
          </div>
          <h3>{t("categoryFee", locale)}</h3>
          <div className="admin-category-fees">
            {demo.categories.map((category) => (
              <label key={category}>
                {categoryLabel(category, locale)}
                <span className="currency-input">
                  <span>{t("etb", locale)}</span>
                  <input
                    className="field"
                    type="number"
                    min="0"
                    aria-label={`${t("leadFee", locale)}: ${categoryLabel(category, locale)}`}
                    value={leadFees[category] ?? 0}
                    onChange={(event) =>
                      setLeadFees((current) => ({ ...current, [category]: Number(event.target.value) }))
                    }
                  />
                </span>
              </label>
            ))}
          </div>
          <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
            {t("saveChanges", locale)}
          </button>
        </form>
      </FormState>
      <section className="page-stack">
        <h2>{t("feeStatements", locale)}</h2>
        <input
          className="field"
          aria-label={t("searchRecords", locale)}
          placeholder={t("searchPlaceholder", locale)}
          value={feeQuery}
          onChange={(event) => setFeeQuery(event.target.value)}
        />
        <ListState locale={locale} items={filteredFees.length} loading={loading} noResults={!!feeQuery} emptyKey="noFees">
          <div className="stacked-list">
            {filteredFees.map((fee) => (
              <article className="card admin-fee-row" key={fee.id}>
                <div>
                  <p className="eyebrow">
                    {t("sample", locale)} · {formatDate(fee.date, locale)}
                  </p>
                  <h3>
                    {fee.id} · {demo.vendors.find((vendor) => vendor.id === fee.vendorId)?.name}
                  </h3>
                  <p className="small-note">
                    {t("inquiry", locale)} {fee.inquiryId} · {formatETB(fee.amount, locale)}
                  </p>
                </div>
                <div className="admin-fee-actions">
                  <StatusBadge status={fee.status} locale={locale} />
                  <input
                    className="field"
                    type="number"
                    min="0"
                    aria-label={`${t("adjustFee", locale)} ${fee.id}`}
                    value={adjust[fee.id] ?? String(fee.amount)}
                    onChange={(event) => setAdjust((current) => ({ ...current, [fee.id]: event.target.value }))}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => feeAction(fee, fee.status, Number(adjust[fee.id] ?? fee.amount))}
                  >
                    {t("adjustFee", locale)}
                  </button>
                  {fee.status !== "Waived" && (
                    <button type="button" className="btn btn-danger" onClick={() => feeAction(fee, "Waived")}>
                      {t("waiveFee", locale)}
                    </button>
                  )}
                  {fee.status === "Outstanding" && (
                    <button type="button" className="btn btn-primary" onClick={() => feeAction(fee, "Paid")}>
                      {t("markPaid", locale)}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </ListState>
      </section>
    </div>
  );
}

export function AdminReports() {
  const demo = useDemo();
  const { locale } = demo;
  const [report, setReport] = useState<"bookings" | "fees" | "vendors" | "venues" | "inquiries">("bookings");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [generated, setGenerated] = useState(false);
  const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
  const reportHeaderKeys =
    report === "bookings"
      ? ["booking", "customer", "venue", "date", "status", "source"]
      : report === "inquiries"
      ? ["inquiry", "customer", "vendor", "date", "status"]
      : report === "fees"
      ? ["feeStatement", "vendor", "date", "status", "amount"]
      : report === "vendors"
      ? ["category", "vendors", "activeVendors", "revenueCollected"]
      : ["venue", "area", "capacity", "confirmedEvents", "revenue"];
  const rawRows: string[][] =
    report === "bookings"
      ? demo.bookings
          .filter((item) => inRange(item.eventDate))
          .map((item) => [
            item.id,
            item.customer,
            demo.venues.find((venue) => venue.id === item.venueId)?.name || "",
            item.eventDate,
            item.status,
            item.source,
          ])
      : report === "inquiries"
      ? demo.inquiries
          .filter((item) => inRange(item.eventDate))
          .map((item) => [
            item.id,
            item.customer,
            demo.vendors.find((vendor) => vendor.id === item.vendorId)?.name || "",
            item.eventDate,
            item.status,
          ])
      : report === "fees"
      ? demo.fees
          .filter((item) => inRange(item.date))
          .map((item) => [
            item.id,
            demo.vendors.find((vendor) => vendor.id === item.vendorId)?.name || "",
            item.date,
            item.status,
            formatETB(item.amount, locale),
          ])
      : report === "vendors"
      ? demo.categories.map((category) => {
          const vendors = demo.vendors.filter((vendor) => vendor.category === category);
          const vendorIds = new Set(vendors.map((vendor) => vendor.id));
          const paidFees = demo.fees.filter((fee) => inRange(fee.date) && vendorIds.has(fee.vendorId) && fee.status === "Paid");
          return [
            categoryLabel(category, locale),
            formatNumber(vendors.length, locale),
            formatNumber(vendors.filter((vendor) => vendor.status === "Active").length, locale),
            formatETB(paidFees.reduce((sum, fee) => sum + fee.amount, 0), locale),
          ];
        })
      : demo.venues.map((venue) => {
          const confirmed = demo.bookings.filter(
            (booking) =>
              booking.venueId === venue.id &&
              inRange(booking.eventDate) &&
              (booking.status === "Confirmed" || booking.status === "Completed")
          );
          return [
            venue.name,
            venue.area,
            formatNumber(venue.capacity, locale),
            formatNumber(confirmed.length, locale),
            formatETB(confirmed.reduce((sum, booking) => sum + booking.total, 0), locale),
          ];
        });
  const rows = rawRows.filter((row) => row.join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  function exportCsv() {
    const header = reportHeaderKeys.map((key) => t(key, locale));
    const csv = [header, ...rows]
      .map((row) => row.map((field) => `"${String(field).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `sample-${report}-report.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    setGenerated(true);
  }
  return (
    <div className="page-stack">
      <PageTitle title={t("reportsTitle", locale)} description={t("reportsUseSample", locale)} />
      <DemoNotice />
      <section className="card report-filters">
        <div>
          <label className="label" htmlFor="report-type">
            {t("reportType", locale)}
          </label>
          <select
            id="report-type"
            className="field"
            value={report}
            onChange={(event) => {
              setReport(event.target.value as typeof report);
              setGenerated(false);
            }}
          >
            <option value="bookings">{t("reportBookings", locale)}</option>
            <option value="fees">{t("reportRevenue", locale)}</option>
            <option value="vendors">{t("reportVendors", locale)}</option>
            <option value="venues">{t("reportVenues", locale)}</option>
            <option value="inquiries">{t("reportInquiries", locale)}</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="report-from">
            {t("fromDate", locale)}
          </label>
          <input id="report-from" className="field" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="report-to">
            {t("toDate", locale)}
          </label>
          <input id="report-to" className="field" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="report-search">
            {t("searchRecords", locale)}
          </label>
          <input
            id="report-search"
            className="field"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("searchPlaceholder", locale)}
          />
        </div>
        <button className="btn btn-primary" type="button" onClick={() => setGenerated(true)}>
          {t("generateReport", locale)}
        </button>
      </section>
      <div className="report-actions">
        <button type="button" className="btn btn-secondary" onClick={exportCsv}>
          <Download size={15} aria-hidden="true" />
          {t("exportCsv", locale)}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setGenerated(true);
            window.print();
          }}
        >
          <FileText size={15} aria-hidden="true" />
          {t("exportPdf", locale)}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
          <Printer size={15} aria-hidden="true" />
          {t("print", locale)}
        </button>
      </div>
      {generated && (
        <p className="inline-notice" role="status">
          {t("reportGenerated", locale)} · {formatNumber(rows.length, locale)}
        </p>
      )}
      <ListState locale={locale} items={rows.length} loading={false} noResults={Boolean(from || to || query)} emptyKey="noData">
        <div className="responsive-table">
          <table>
            <thead>
              <tr>
                {reportHeaderKeys.map((key) => (
                  <th key={key}>{t(key, locale)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 100).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={`${rowIndex}-${cellIndex}`} data-label={t(reportHeaderKeys[cellIndex], locale)}>
                      {statusValues.includes(cell) ? <StatusBadge status={cell} locale={locale} /> : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ListState>
    </div>
  );
}

export function AdminUsers() {
  const demo = useDemo();
  const { locale } = demo;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminStaff["role"]>("Venue Manager");
  const [permissions, setPermissions] = useState<string[]>([]);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const filtered = demo.staffAccounts.filter((item) =>
    `${item.name} ${item.email} ${item.role}`.toLowerCase().includes(query.toLowerCase())
  );
  const permissionList = ["bookings", "calendar", "venues", "vendors", "inquiries", "payments", "revenue", "reports", "settings"];

  function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email)) {
      setStatus("error");
      setMessage(t("errorKeep", locale));
      return;
    }
    setStatus("loading");
    setTimeout(() => {
      demo.saveStaffAccount({
        id: `staff-${Date.now()}`,
        name: name.trim(),
        email: email.trim(),
        role,
        permissions: permissions.length ? permissions : role === "Super Admin" ? ["all"] : [],
      });
      setName("");
      setEmail("");
      setPermissions([]);
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 220);
  }

  return (
    <div className="page-stack">
      <PageTitle title={t("usersRoles", locale)} description={t("userRoleHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card admin-form-grid" onSubmit={create} noValidate>
          <Field label={t("fullName", locale)} id="staff-name" value={name} onChange={setName} />
          <Field label={t("email", locale)} id="staff-email" type="email" value={email} onChange={setEmail} />
          <div>
            <label className="label" htmlFor="staff-role-select">
              {t("role", locale)}
            </label>
            <select
              id="staff-role-select"
              className="field"
              value={role}
              onChange={(event) => setRole(event.target.value as AdminStaff["role"])}
            >
              {(["Super Admin", "Venue Manager", "Vendor Manager", "Finance"] as const).map((item) => (
                <option key={item} value={item}>
                  {t(
                    item === "Super Admin"
                      ? "superAdmin"
                      : item === "Venue Manager"
                      ? "venueManager"
                      : item === "Vendor Manager"
                      ? "vendorManager"
                      : "finance",
                    locale
                  )}
                </option>
              ))}
            </select>
          </div>
          <fieldset className="admin-permissions admin-form-full">
            <legend>{t("userPermissions", locale)}</legend>
            <div className="permission-grid">
              {permissionList.map((item) => (
                <label key={item}>
                  <input
                    type="checkbox"
                    checked={permissions.includes(item)}
                    onChange={(event) =>
                      setPermissions((current) =>
                        event.target.checked ? [...current, item] : current.filter((entry) => entry !== item)
                      )
                    }
                  />
                  {t(item, locale)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="admin-form-full">
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              {t("createAccount", locale)}
            </button>
          </div>
        </form>
      </FormState>
      <label className="label" htmlFor="staff-search">
        {t("search", locale)}
      </label>
      <input
        id="staff-search"
        className="field"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("searchPlaceholder", locale)}
      />
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={!!query} emptyKey="noStaff">
        <div className="admin-record-list">
          {filtered.map((account) => (
            <StaffRow account={account} key={account.id} />
          ))}
        </div>
      </ListState>
    </div>
  );
}

function StaffRow({ account }: { account: AdminStaff }) {
  const demo = useDemo();
  const { locale } = demo;
  const [role, setRole] = useState(account.role);
  return (
    <article className="card admin-record">
      <div>
        <h2>{account.name}</h2>
        <p>{account.email}</p>
        <p className="small-note">
          {t("userPermissions", locale)}: {account.permissions.join(", ") || t("none", locale)}
        </p>
      </div>
      <div className="admin-record-actions">
        <label className="sr-only" htmlFor={`role-${account.id}`}>
          {t("role", locale)}
        </label>
        <select
          id={`role-${account.id}`}
          className="field"
          value={role}
          onChange={(event) => setRole(event.target.value as AdminStaff["role"])}
        >
          {(["Super Admin", "Venue Manager", "Vendor Manager", "Finance"] as const).map((item) => (
            <option key={item} value={item}>
              {t(
                item === "Super Admin"
                  ? "superAdmin"
                  : item === "Venue Manager"
                  ? "venueManager"
                  : item === "Vendor Manager"
                  ? "vendorManager"
                  : "finance",
                locale
              )}
            </option>
          ))}
        </select>
        <button className="btn btn-secondary" type="button" onClick={() => demo.saveStaffAccount({ ...account, role })}>
          {t("saveChanges", locale)}
        </button>
      </div>
    </article>
  );
}

export function AdminNotifications() {
  const demo = useDemo();
  const { locale } = demo;
  const [read, setRead] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const titleKey: Record<string, string> = {
    "NT-1": "notificationBooking",
    "NT-2": "notificationVendor",
    "NT-3": "notificationCalendar",
  };
  const filtered = mockNotifications.filter((item) =>
    `${t(titleKey[item.id], locale)} ${t(`${titleKey[item.id]}Detail`, locale)}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <PageTitle title={t("notificationCenter", locale)} description={t("notificationsHelp", locale)} />
      <input
        className="field"
        aria-label={t("searchRecords", locale)}
        placeholder={t("searchPlaceholder", locale)}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={!!query} emptyKey="noNotifications">
        <div className="admin-record-list">
          {filtered.map((item) => (
            <article className="card admin-record" key={item.id}>
              <div>
                <p className="eyebrow">{formatDate(item.date, locale)}</p>
                <h2>{t(titleKey[item.id], locale)}</h2>
                <p className="muted">{t(`${titleKey[item.id]}Detail`, locale)}</p>
              </div>
              <span className="tag">{read.includes(item.id) ? t("read", locale) : t("unread", locale)}</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setRead((current) => (current.includes(item.id) ? current : [...current, item.id]))}
              >
                {t("markRead", locale)}
              </button>
            </article>
          ))}
        </div>
      </ListState>
      <Link className="text-link" href="/notifications">
        {t("customerNotifications", locale)}
      </Link>
    </div>
  );
}

export function AdminSettings() {
  const demo = useDemo();
  const { locale } = demo;
  const [preferences, setPreferences] = useState(demo.notificationPreferences);
  const [venueRule, setVenueRule] = useState(demo.contactVenueAfterDeposit);
  const [vendorRule, setVendorRule] = useState(demo.contactVendorAfterAcceptance);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  function save(event: React.FormEvent) {
    event.preventDefault();
    setStatus("loading");
    setTimeout(() => {
      demo.setContactRules(venueRule, vendorRule);
      demo.saveNotificationPreferences(preferences);
      demo.addAuditRecord("auditSystemSettingsSaved", "Contact visibility and notification preferences");
      setStatus("success");
      setMessage(t("settingsSaved", locale));
    }, 220);
  }
  return (
    <div className="page-stack">
      <PageTitle title={t("settingsLabel", locale)} description={t("settingsHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={save}>
          <h2>{t("contactVisibility", locale)}</h2>
          <label className="label" htmlFor="venue-contact-rule">
            {t("contactRuleVenue", locale)}
          </label>
          <select
            id="venue-contact-rule"
            className="field"
            value={venueRule ? "after" : "hidden"}
            onChange={(event) => setVenueRule(event.target.value === "after")}
          >
            <option value="after">{t("afterDeposit", locale)}</option>
            <option value="hidden">{t("maskedContact", locale)}</option>
          </select>
          <label className="label" htmlFor="vendor-contact-rule">
            {t("contactRuleVendor", locale)}
          </label>
          <select
            id="vendor-contact-rule"
            className="field"
            value={vendorRule ? "after" : "hidden"}
            onChange={(event) => setVendorRule(event.target.value === "after")}
          >
            <option value="after">{t("afterAcceptance", locale)}</option>
            <option value="hidden">{t("maskedContact", locale)}</option>
          </select>
          <h2 className="mt-6">{t("notificationSettings", locale)}</h2>
          <div className="permission-grid">
            {Object.entries(preferences).map(([key, value]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={value}
                  onChange={(event) => setPreferences((current) => ({ ...current, [key]: event.target.checked }))}
                />
                {t(`notify${key[0].toUpperCase()}${key.slice(1)}`, locale)}
              </label>
            ))}
          </div>
          <h2 className="mt-6">{t("systemStatus", locale)}</h2>
          <p className="inline-notice">
            <ShieldAlert size={15} aria-hidden="true" />
            {t("backupStatusText", locale)}
          </p>
          <p>
            {t("availableLanguages", locale)}: {t("languageEnglish", locale)} · {t("languageAmharic", locale)}
          </p>
          <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
            {t("saveChanges", locale)}
          </button>
        </form>
      </FormState>
    </div>
  );
}

export function AdminAudit() {
  const { locale, auditLog } = useDemo();
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const filtered = auditLog.filter((record) =>
    `${t(record.action, locale)} ${record.details} ${record.actor}`.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <PageTitle title={t("auditLog", locale)} description={t("auditHelp", locale)} />
      <input
        className="field"
        aria-label={t("searchRecords", locale)}
        placeholder={t("searchPlaceholder", locale)}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={!!query} emptyKey="noAudit">
        <div className="admin-record-list">
          {filtered.map((record) => (
            <AuditRow record={record} key={record.id} />
          ))}
        </div>
      </ListState>
    </div>
  );
}

function AuditRow({ record }: { record: AuditRecord }) {
  const { locale } = useDemo();
  return (
    <article className="card admin-record">
      <div>
        <p className="eyebrow">
          {formatDate(record.at, locale)} · {staffRoleLabel(record.actor, locale)}
        </p>
        <h2>{t(record.action, locale)}</h2>
        <p className="muted">{record.details}</p>
      </div>
      <Activity size={18} aria-hidden="true" />
    </article>
  );
}

export function AdminContent() {
  const demo = useDemo();
  const { locale } = demo;
  const [content, setContent] = useState(demo.staticContent);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  function save(event: React.FormEvent) {
    event.preventDefault();
    if (Object.values(content).some((value) => !value.trim())) {
      setStatus("error");
      setMessage(t("errorKeep", locale));
      return;
    }
    setStatus("loading");
    setTimeout(() => {
      demo.saveStaticContent(content);
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 220);
  }
  return (
    <div className="page-stack">
      <PageTitle title={t("contentEditor", locale)} description={t("contentEditorHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={save}>
          {(["faq", "terms", "privacy"] as const).map((key) => (
            <section className="content-language-edit" key={key}>
              <h2>{t(key, locale)}</h2>
              <label className="label" htmlFor={`${key}-en`}>
                {t("languageEnglish", locale)}
              </label>
              <textarea
                id={`${key}-en`}
                className="field textarea"
                value={content[`${key}_en`] || ""}
                onChange={(event) => setContent((current) => ({ ...current, [`${key}_en`]: event.target.value }))}
              />
              <label className="label" htmlFor={`${key}-am`}>
                {t("languageAmharic", locale)}
              </label>
              <textarea
                id={`${key}-am`}
                className="field textarea"
                value={content[`${key}_am`] || ""}
                onChange={(event) => setContent((current) => ({ ...current, [`${key}_am`]: event.target.value }))}
              />
            </section>
          ))}
          <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
            {t("saveChanges", locale)}
          </button>
        </form>
      </FormState>
    </div>
  );
}
