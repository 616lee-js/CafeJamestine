import { ReferenceManager } from "./reference-manager";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";

export default function ReferencePage() {
  return (
    <div className="flex max-w-[var(--detail-measure)] flex-col gap-6">
      <PageHeader
        title="Reference"
        description={
          <>
            Your own lists. Anything you add here becomes selectable everywhere else.
            Renaming fixes spelling wherever it&apos;s used; deleting is blocked while an item
            is in use.
          </>
        }
      />
      <ReferenceManager />
    </div>
  );
}
