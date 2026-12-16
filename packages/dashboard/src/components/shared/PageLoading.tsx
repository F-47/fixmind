import { pageMain } from "@/components/shared/layoutStyles";

export function PageLoading({ message }: { message: string }) {
  return (
    <main className={pageMain}>
      <p role="status" className="text-base text-muted">
        {message}
      </p>
    </main>
  );
}
