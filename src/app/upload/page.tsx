import { Suspense } from "react";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { UploadClient } from "@/components/upload/UploadClient";
import { getCurrentUser } from "@/lib/auth/current";

export const metadata = { title: "Upload papers", description: "Share NUST past papers anonymously in under a minute." };
export const dynamic = "force-dynamic";

export default async function UploadPage() {
  const user = await getCurrentUser().catch(() => null);
  return (
    <Container className="max-w-3xl py-8 sm:py-10">
      <PageHeader title="Share past papers" description={user ? "Pick the module, drop your PDFs, check the details, done. Your uploads count towards your profile." : "No account needed. Pick the module, drop your PDFs, check the details, done."} />
      <div className="mt-8">
        <Suspense>
          <UploadClient />
        </Suspense>
      </div>
    </Container>
  );
}
