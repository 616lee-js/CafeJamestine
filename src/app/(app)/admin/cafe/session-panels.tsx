"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { CafeSessionStatus, HomeCafeSession } from "@/lib/db-types";
import { actionError, thrownMessage } from "@/lib/action-result";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionButton } from "@/components/action-button";
import { EditPanel } from "@/components/edit-panel";
import {
  createHomeCafeSession,
  deleteHomeCafeSession,
  updateHomeCafeSession,
} from "../actions";

// Shared by the Cafe page (one sitting) and Cafe sessions (all of them).

export const STATUS_LABEL: Record<CafeSessionStatus, string> = {
  planned: "Planned",
  active: "Taking orders",
  ended: "Ended",
};

/** An ISO timestamp as a value a <input type="datetime-local"> will accept, in local time. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function sessionLabel(s: HomeCafeSession): string {
  if (s.name) return s.name;
  if (s.scheduled_at) {
    return new Date(s.scheduled_at).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return new Date(s.created_at).toLocaleDateString();
}

/** A moment as a clock time when it's today, otherwise with its date in front. */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

/** The sitting's state as a pill: indigo with a dot while it takes orders. */
export function CafeStatusPill({ status }: { status: CafeSessionStatus }) {
  if (status === "active")
    return (
      <Badge dot className="bg-secondary text-primary">
        {STATUS_LABEL.active}
      </Badge>
    );
  if (status === "ended") return <Badge tone="session-complete">{STATUS_LABEL.ended}</Badge>;
  return <Badge variant="secondary">{STATUS_LABEL.planned}</Badge>;
}

export function PlanPanel({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);

  async function plan() {
    setBusy(true);
    try {
      const err = actionError(await createHomeCafeSession(name, when));
      if (err) return void toast.error(err);
      onDone();
    } catch (e) {
      toast.error(thrownMessage(e, "Could not plan that session."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditPanel
      onCancel={onDone}
      onSave={plan}
      saving={busy}
      saveLabel={
        <>
          <Plus />
          Plan session
        </>
      }
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="plan-name">Name</Label>
          <Input
            id="plan-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Saturday morning"
            autoFocus
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="plan-when">Planned for</Label>
          <Input
            id="plan-when"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="w-auto"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        An estimate for your own planning — it never opens or closes the session on its own.
      </p>
    </EditPanel>
  );
}

export function SessionEditPanel({
  session,
  onDone,
}: {
  session: HomeCafeSession;
  onDone: () => void;
}) {
  const [name, setName] = useState(session.name ?? "");
  const [when, setWhen] = useState(toLocalInput(session.scheduled_at));
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const err = actionError(
        await updateHomeCafeSession(session.id, { name, scheduled_at: when }),
      );
      if (err) return void toast.error(err);
      onDone();
    } catch (e) {
      toast.error(thrownMessage(e, "Could not save that session."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditPanel
      title="Editing"
      description="Changes save when you press Save."
      onCancel={onDone}
      onSave={save}
      saving={busy}
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor={`edit-name-${session.id}`}>Name</Label>
          <Input
            id={`edit-name-${session.id}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Saturday morning"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`edit-when-${session.id}`}>Planned for</Label>
          <Input
            id={`edit-when-${session.id}`}
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="w-auto"
          />
        </div>
      </div>
      {/* Clearing a mistaken plan. The action refuses once the session has any orders. */}
      {session.status === "planned" && (
        <div>
          <ActionButton
            variant="ghost"
            size="sm"
            className="text-destructive"
            confirm={{
              title: `Delete “${sessionLabel(session)}”?`,
              description: "Only an unused plan can be deleted. This cannot be undone.",
              confirmLabel: "Delete",
            }}
            onAction={() => deleteHomeCafeSession(session.id)}
          >
            <Trash2 />
            Delete
          </ActionButton>
        </div>
      )}
    </EditPanel>
  );
}
