import type { Metadata } from "next";
import AdminApp from "@/components/AdminApp";

export const metadata: Metadata = {
  title: "개미 관리자",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminApp />;
}
