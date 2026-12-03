import { evaluateFormula, roundAwayFromZero } from '@/services/calculator/ast/evaluator';

export interface DagNode {
  id: string;
  name: string;
  displayOrder: number;
}

export interface DagEdge {
  sourceItemId: string;
  dependentItemId: string;
  relationType: 'OBLIGATORIA' | 'OPCIONAL' | 'INDEPENDIENTE';
  factorOrFormula?: string | null;
  onOriginExcluded?: 'AUTO_EXCLUDE' | 'KEEP';
}

export class DagCycleError extends Error {
  readonly errorCode = 'CIRCULAR_DEPENDENCY_DETECTED';
  readonly cycleItems: string[];

  constructor(cycleItems: string[]) {
    super(`Dependencia circular detectada en los conceptos: [${cycleItems.join(', ')}].`);
    this.cycleItems = cycleItems;
  }
}

/**
 * Ordenamiento topologico y deteccion de ciclos mediante el algoritmo de Kahn.
 */
export function sortTopologically(nodes: DagNode[], edges: DagEdge[]): string[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const inDegree = new Map(nodes.map((n) => [n.id, 0]));
  const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));

  for (const edge of edges) {
    if (edge.sourceItemId === edge.dependentItemId) {
      const selfName = nodeMap.get(edge.sourceItemId)?.name ?? edge.sourceItemId;
      throw new DagCycleError([selfName]);
    }
    if (!nodeMap.has(edge.sourceItemId) || !nodeMap.has(edge.dependentItemId)) {
      throw new Error('La dependencia referencia un concepto que no pertenece a la plantilla.');
    }
    adj.get(edge.sourceItemId)!.push(edge.dependentItemId);
    inDegree.set(edge.dependentItemId, (inDegree.get(edge.dependentItemId) ?? 0) + 1);
  }

  const sortReady = (arr: string[]) => {
    arr.sort((a, b) => {
      const na = nodeMap.get(a)!;
      const nb = nodeMap.get(b)!;
      if (na.displayOrder !== nb.displayOrder) return na.displayOrder - nb.displayOrder;
      return na.name.localeCompare(nb.name);
    });
  };

  const ready = nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0).map((n) => n.id);
  sortReady(ready);

  const ordered: string[] = [];
  while (ready.length > 0) {
    const currentId = ready.shift()!;
    ordered.push(currentId);

    for (const depId of adj.get(currentId) ?? []) {
      const next = (inDegree.get(depId) ?? 0) - 1;
      inDegree.set(depId, next);
      if (next === 0) {
        ready.push(depId);
      }
    }
    sortReady(ready);
  }

  if (ordered.length < nodes.length) {
    const processed = new Set(ordered);
    const cycleNames = nodes
      .filter((n) => !processed.has(n.id))
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((n) => n.name);
    throw new DagCycleError(cycleNames);
  }

  return ordered;
}

export interface CascadeItemState {
  id: string;
  name: string;
  displayOrder: number;
  formula?: string | null;
  baseQuantity: number;
  isIncluded: boolean;
  isQuantityManual: boolean;
  hasPendingRecalcWarning: boolean;
  suggestedQuantity: number | null;
}

/**
 * Recorre los conceptos en orden topologico aplicando formulas, dependencias y
 * protegiendo cantidades editadas manualmente (PRD.md seccion 5.2).
 */
export function evaluateDagCascade(
  items: CascadeItemState[],
  edges: DagEdge[],
  variables: Record<string, number>
): CascadeItemState[] {
  const orderedIds = sortTopologically(
    items.map((i) => ({ id: i.id, name: i.name, displayOrder: i.displayOrder })),
    edges
  );

  const byId = new Map(items.map((item) => [item.id, { ...item }]));
  const incomingByDep = new Map<string, DagEdge[]>();
  for (const edge of edges) {
    const list = incomingByDep.get(edge.dependentItemId) ?? [];
    list.push(edge);
    incomingByDep.set(edge.dependentItemId, list);
  }

  for (const id of orderedIds) {
    const current = byId.get(id)!;
    const incoming = incomingByDep.get(id) ?? [];

    // 1. Evaluar si alguna dependencia obligatoria excluye al dependiente.
    let autoExcluded = false;
    for (const edge of incoming) {
      const source = byId.get(edge.sourceItemId)!;
      if (!source.isIncluded && edge.relationType === 'OBLIGATORIA' && (edge.onOriginExcluded ?? 'AUTO_EXCLUDE') === 'AUTO_EXCLUDE') {
        autoExcluded = true;
        break;
      }
    }

    if (autoExcluded) {
      current.isIncluded = false;
    }

    // 2. Calcular nueva cantidad sugerida desde formula propia o formula/factor de la dependencia.
    let computedQty: number | null = null;
    if (incoming.length > 0) {
      const primary = incoming[0]!;
      const source = byId.get(primary.sourceItemId)!;
      const sourceQty = source.isIncluded ? source.baseQuantity : 0;
      if (primary.factorOrFormula && primary.factorOrFormula.trim().length > 0) {
        computedQty = evaluateFormula(primary.factorOrFormula, {
          ...variables,
          origen_cantidad: sourceQty,
          source_qty: sourceQty,
        });
      } else {
        computedQty = sourceQty;
      }
    } else if (current.formula && current.formula.trim().length > 0) {
      computedQty = evaluateFormula(current.formula, variables);
    }

    if (computedQty !== null) {
      const rounded = roundAwayFromZero(computedQty, 4);
      if (current.isQuantityManual) {
        if (Math.abs(rounded - current.baseQuantity) > 0.00001) {
          current.hasPendingRecalcWarning = true;
          current.suggestedQuantity = rounded;
        } else {
          current.hasPendingRecalcWarning = false;
          current.suggestedQuantity = null;
        }
      } else {
        current.baseQuantity = rounded;
        current.hasPendingRecalcWarning = false;
        current.suggestedQuantity = null;
      }
    }
  }

  return orderedIds.map((id) => byId.get(id)!);
}
