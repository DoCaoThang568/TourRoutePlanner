export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-bg px-6 text-center text-fg">
      <div className="max-w-lg rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <p className="text-xs font-semibold tracking-wider text-accent uppercase">
          Tour Route Planner v2.0
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">
          Lập lịch trình du lịch thông minh
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-fg-muted">
          Khung ứng dụng Next.js đang được khởi tạo (Phase 1). Bản đồ vector
          MapLibre, tối ưu lộ trình Held-Karp / Or-opt và định tuyến xe máy
          Valhalla sẽ được tích hợp trong các bước tiếp theo.
        </p>
      </div>
    </main>
  );
}
