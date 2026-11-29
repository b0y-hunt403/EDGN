import { GuaranteeRegistryList } from "@/features/guarantees/guarantee-registry-list";
import { PageHeader } from "@/components/shared/page-header";

export default function GuaranteesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Registry"
        title="Guarantees"
        description="Guarantees you are authorised to see, as recorded in the NGELP national registry."
      />
      <GuaranteeRegistryList />
    </div>
  );
}