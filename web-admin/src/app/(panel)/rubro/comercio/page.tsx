import { SectorOperationsPage } from "@/components/industry/SectorOperationsPage";

const config = {
  moduleCode: "RETAIL_POS",
  eyebrow: "Comercio · punto de venta",
  title: "Venta rápida",
  description: "Selecciona productos del catálogo, arma el carrito y emite una boleta de mostrador.",
  mode: "catalog",
} as const;

export default function CommercePage() {
  return <SectorOperationsPage config={config} />;
}
