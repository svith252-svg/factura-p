import { SectorOperationsPage } from "@/components/industry/SectorOperationsPage";

const config = {
  moduleCode: "FOOD_ORDERS",
  eyebrow: "Alimentos · pedidos",
  title: "Pedidos y cobro",
  description: "Registra pedidos de mesa, para llevar o delivery con productos del catálogo.",
  mode: "catalog",
  showOrderType: true,
} as const;

export default function FoodPage() {
  return <SectorOperationsPage config={config} />;
}
