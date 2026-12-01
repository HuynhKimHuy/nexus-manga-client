"use client";

import { EmptyState } from "@/components/ui";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="container">
      <EmptyState
        error
        title="Có chút gián đoạn"
        description="Không thể tải nội dung lúc này. Hãy thử lại nhé."
        action="Thử lại"
        onAction={reset}
      />
    </div>
  );
}
