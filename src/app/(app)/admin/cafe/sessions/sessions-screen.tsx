"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { Pencil, Play, Plus, X } from "lucide-react";
import type { CafeSessionStatus, HomeCafeSession } from "@/lib/db-types";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/action-button";
import { PageHeader } from "@/components/page-header";
import { SectionHeading } from "@/components/section-heading";
import { cn } from "@/lib/utils";
import { activateHomeCafeSession, endHomeCafeSession } from "../../actions";
import { PlanPanel, SessionEditPanel, STATUS_LABEL, formatWhen, sessionLabel } from "../session-panels";

export type SessionRow = { session: HomeCafeSession; orders: number; inProgress: number };

const GROUPS: CafeSessionStatus[] = ["active", "planned", "ended"];

const orders = (n: number) => `${n} order${n === 1 ? "" : "s"}`;

function meta({ session: s, orders: n, inProgress }: SessionRow): string {
  if (s.status === "active") {
    return [s.started_at ? `Open since ${formatWhen(s.started_at)}` : null, `${orders(n)}, ${inProgress} in progress`]
      .filter(Boolean)
      .join(" · ");
  }
  if (s.status === "planned") {
    return s.scheduled_at ? `Planned for ${formatWhen(s.scheduled_at)}` : "No planned time";
  }
  return [s.ended_at ? `Ended ${formatWhen(s.ended_at)}` : null, orders(n)].filter(Boolean).join(" · ");
}

/**
 * planned -> active -> ended, all by hand. The planned time is an estimate and nothing more: it
 * does not open the session when it arrives, and running past it does not close one.
 */
export function CafeSessionsScreen({ rows }: { rows: SessionRow[] }) {
  const [planning, setPlanning] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <div className="flex max-w-[900px] flex-col gap-6">
      <div className="flex flex-col gap-4">
        <PageHeader
          title="Cafe sessions"
          description="Plan a sitting, open it to take orders, end it when you're done. One can take orders at a time."
          action={
            <Button size="touch" onClick={() => setPlanning((v) => !v)}>
              <Plus />
              Plan a session
            </Button>
          }
        />
        {planning && <PlanPanel onDone={() => setPlanning(false)} />}
      </div>

      {GROUPS.map((status) => {
        const group = rows.filter((r) => r.session.status === status);
        if (group.length === 0) return null;
        return (
          <section key={status} className="flex flex-col gap-3">
            <SectionHeading>{STATUS_LABEL[status]}</SectionHeading>
            <ul className="overflow-hidden rounded-xl border border-border bg-card">
              {group.map((row, i) => {
                const s = row.session;
                return (
                  <Fragment key={s.id}>
                    <li
                      className={cn(
                        "flex min-h-[60px] flex-wrap items-center justify-between gap-4 px-4 py-2.5",
                        i > 0 && "border-t border-rule-faint",
                      )}
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="flex items-center gap-2 text-base font-semibold text-heading">
                          {s.status === "active" && (
                            <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />
                          )}
                          {sessionLabel(s)}
                        </span>
                        <span className="text-[13px] text-muted-foreground">{meta(row)}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {s.status === "active" && (
                          <>
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/admin/cafe?session=${s.id}`}>Open</Link>
                            </Button>
                            <ActionButton
                              size="sm"
                              variant="ghost"
                              confirm={{
                                title: "End this session?",
                                description:
                                  "New orders stop immediately. The orders already placed stay here, and you can reactivate the session later.",
                                confirmLabel: "End session",
                              }}
                              confirmVariant="default"
                              onAction={() => endHomeCafeSession(s.id)}
                            >
                              <X />
                              End
                            </ActionButton>
                          </>
                        )}
                        {s.status === "planned" && (
                          <>
                            <ActionButton
                              size="sm"
                              variant="outline"
                              onAction={() => activateHomeCafeSession(s.id)}
                            >
                              <Play />
                              Activate
                            </ActionButton>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-expanded={editingId === s.id}
                              onClick={() => setEditingId((id) => (id === s.id ? null : s.id))}
                            >
                              <Pencil />
                              Edit
                            </Button>
                          </>
                        )}
                        {s.status === "ended" && (
                          <>
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/admin/cafe?session=${s.id}`}>View</Link>
                            </Button>
                            <ActionButton
                              size="sm"
                              variant="ghost"
                              onAction={() => activateHomeCafeSession(s.id)}
                            >
                              <Play />
                              Reactivate
                            </ActionButton>
                          </>
                        )}
                      </div>
                    </li>
                    {editingId === s.id && (
                      <li className="border-t border-rule-faint p-3">
                        <SessionEditPanel session={s} onDone={() => setEditingId(null)} />
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ul>
          </section>
        );
      })}

      {rows.length === 0 && !planning && (
        <p className="text-sm text-muted-foreground">No café sessions yet.</p>
      )}
    </div>
  );
}
