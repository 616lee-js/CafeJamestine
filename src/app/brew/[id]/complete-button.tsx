"use client";

import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";

// Advances to the Feedback phase. Does NOT freeze — the session stays active/editable; only
// Mark complete changes status.
export function CompleteButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  return (
    <Button
      size="hero"
      className="w-full"
      onClick={() => router.push(`/sessions/${sessionId}?phase=feedback`)}
    >
      <Check className="size-[22px]" />
      Done brewing
    </Button>
  );
}
