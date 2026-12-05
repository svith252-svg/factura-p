import { SectorOperationsPage } from "@/components/industry/SectorOperationsPage";

const config = {
  moduleCode: "SECURITY_CONTRACTS",
  eyebrow: "Seguridad · contratos",
  title: "Servicios de seguridad",
  description: "Emite servicios de vigilancia con una referencia opcional al contrato.",
  mode: "service",
  serviceDescription: "Servicio de seguridad",
  referenceLabel: "Referencia de contrato",
} as const;

export default function SecurityPage() {
  return <SectorOperationsPage config={config} />;
}
