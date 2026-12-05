import { SectorOperationsPage } from "@/components/industry/SectorOperationsPage";

const config = {
  moduleCode: "TRANSPORT_DISPATCH",
  eyebrow: "Transporte · despacho",
  title: "Fletes y encomiendas",
  description: "Emite servicios de transporte y registra la referencia de la guía.",
  mode: "service",
  serviceDescription: "Servicio de flete",
  referenceLabel: "Número de guía",
} as const;

export default function TransportPage() {
  return <SectorOperationsPage config={config} />;
}
