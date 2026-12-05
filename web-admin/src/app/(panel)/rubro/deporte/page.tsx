import { SectorOperationsPage } from "@/components/industry/SectorOperationsPage";

const config = {
  moduleCode: "SPORTS_BOOKINGS",
  eyebrow: "Deporte · socios",
  title: "Reservas y membresías",
  description: "Busca socios, consulta sus datos personalizados y registra cobros o links de pago.",
  mode: "service",
  serviceDescription: "Reserva o membresía",
  referenceLabel: "Código de socio o reserva",
  showMembers: true,
} as const;

export default function SportsPage() {
  return <SectorOperationsPage config={config} />;
}
