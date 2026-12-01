import { EmptyState } from "@/components/ui";
export default function NotFound() {
  return (
    <div className="container">
      <EmptyState
        title="Trang truyện này chưa được viết"
        description="Đường dẫn không tồn tại hoặc nội dung đã được chuyển đi."
        href="/"
        action="Về trang chủ"
      />
    </div>
  );
}
