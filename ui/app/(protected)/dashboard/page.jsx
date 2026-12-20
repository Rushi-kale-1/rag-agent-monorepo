import Navbar from "@/components/Navbar.jsx";
import DashboardOverview from "@/components/dashboard/DashboardOverview";

// Protected workspace route: /dashboard

export default function Dashboard() {
  return (
    <main className="min-h-screen bg-[#F3F0E8] text-[#171717]">
      <Navbar />
      <DashboardOverview />
    </main>
  );
}
