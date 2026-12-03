using Quotes.Domain.Common;
using Quotes.Domain.Services.FormulaEngine;

namespace Quotes.Domain.Services.DagValidator;

public sealed record DagNode(Guid Id, string Name, int DisplayOrder);
public sealed record DagEdge(Guid SourceItemId, Guid DependentItemId);

public sealed record CascadeEdge(
    Guid SourceItemId,
    Guid DependentItemId,
    string RelationType,
    string? FactorOrFormula,
    string OnOriginExcluded);

public sealed class CascadeItemState
{
    public Guid Id { get; init; }
    public string Name { get; init; } = string.Empty;
    public int DisplayOrder { get; init; }
    public string? Formula { get; init; }
    public decimal BaseQuantity { get; set; }
    public bool IsIncluded { get; set; }
    public bool IsQuantityManual { get; set; }
    public bool HasPendingRecalcWarning { get; set; }
    public decimal? SuggestedQuantity { get; set; }
}

/// <summary>
/// Ordenamiento topologico, deteccion de ciclos (Kahn) y evaluacion en cascada.
/// </summary>
public static class DagCycleDetector
{
    public static IReadOnlyList<Guid> SortTopologically(IReadOnlyList<DagNode> nodes, IReadOnlyList<DagEdge> edges)
    {
        var nodeMap = nodes.ToDictionary(n => n.Id);
        var inDegree = nodes.ToDictionary(n => n.Id, _ => 0);
        var adj = nodes.ToDictionary(n => n.Id, _ => new List<Guid>());

        foreach (var edge in edges)
        {
            if (edge.SourceItemId == edge.DependentItemId)
            {
                var selfName = nodeMap.TryGetValue(edge.SourceItemId, out var sn) ? sn.Name : edge.SourceItemId.ToString();
                throw new DomainException("CIRCULAR_DEPENDENCY_DETECTED",
                    $"Dependencia circular detectada involucrando: [{selfName}].");
            }

            if (!nodeMap.ContainsKey(edge.SourceItemId) || !nodeMap.ContainsKey(edge.DependentItemId))
            {
                throw new DomainException("INVALID_DEPENDENCY", "La dependencia referencia un concepto que no pertenece a la plantilla.");
            }

            adj[edge.SourceItemId].Add(edge.DependentItemId);
            inDegree[edge.DependentItemId]++;
        }

        var ready = nodes
            .Where(n => inDegree[n.Id] == 0)
            .OrderBy(n => n.DisplayOrder)
            .ThenBy(n => n.Name, StringComparer.Ordinal)
            .Select(n => n.Id)
            .ToList();

        var ordered = new List<Guid>(nodes.Count);

        while (ready.Count > 0)
        {
            var currentId = ready[0];
            ready.RemoveAt(0);
            ordered.Add(currentId);

            foreach (var depId in adj[currentId])
            {
                inDegree[depId]--;
                if (inDegree[depId] == 0)
                {
                    ready.Add(depId);
                }
            }

            ready.Sort((a, b) =>
            {
                var cmp = nodeMap[a].DisplayOrder.CompareTo(nodeMap[b].DisplayOrder);
                return cmp != 0 ? cmp : string.Compare(nodeMap[a].Name, nodeMap[b].Name, StringComparison.Ordinal);
            });
        }

        if (ordered.Count < nodes.Count)
        {
            var processedSet = ordered.ToHashSet();
            var cycleNames = nodes
                .Where(n => !processedSet.Contains(n.Id))
                .OrderBy(n => n.DisplayOrder)
                .Select(n => n.Name)
                .ToList();

            throw new DomainException("CIRCULAR_DEPENDENCY_DETECTED",
                $"Dependencia circular detectada en los conceptos: [{string.Join(", ", cycleNames)}].");
        }

        return ordered;
    }

    public static IReadOnlyList<CascadeItemState> EvaluateCascade(
        IReadOnlyList<CascadeItemState> items,
        IReadOnlyList<CascadeEdge> edges,
        IReadOnlyDictionary<string, decimal> variables)
    {
        var orderedIds = SortTopologically(
            items.Select(i => new DagNode(i.Id, i.Name, i.DisplayOrder)).ToList(),
            edges.Select(e => new DagEdge(e.SourceItemId, e.DependentItemId)).ToList());

        var byId = items.ToDictionary(i => i.Id, i => new CascadeItemState
        {
            Id = i.Id,
            Name = i.Name,
            DisplayOrder = i.DisplayOrder,
            Formula = i.Formula,
            BaseQuantity = i.BaseQuantity,
            IsIncluded = i.IsIncluded,
            IsQuantityManual = i.IsQuantityManual,
            HasPendingRecalcWarning = i.HasPendingRecalcWarning,
            SuggestedQuantity = i.SuggestedQuantity
        });

        var incomingByDep = edges.GroupBy(e => e.DependentItemId).ToDictionary(g => g.Key, g => g.ToList());

        foreach (var id in orderedIds)
        {
            var current = byId[id];
            incomingByDep.TryGetValue(id, out var incoming);

            if (incoming is { Count: > 0 })
            {
                foreach (var edge in incoming)
                {
                    var source = byId[edge.SourceItemId];
                    if (!source.IsIncluded && edge.RelationType == "OBLIGATORIA" && edge.OnOriginExcluded == "AUTO_EXCLUDE")
                    {
                        current.IsIncluded = false;
                        break;
                    }
                }
            }

            decimal? computedQty = null;
            if (incoming is { Count: > 0 })
            {
                var primary = incoming[0];
                var source = byId[primary.SourceItemId];
                var sourceQty = source.IsIncluded ? source.BaseQuantity : 0m;
                if (!string.IsNullOrWhiteSpace(primary.FactorOrFormula))
                {
                    var localVars = new Dictionary<string, decimal>(variables)
                    {
                        ["origen_cantidad"] = sourceQty,
                        ["source_qty"] = sourceQty
                    };
                    computedQty = AstFormulaEvaluator.Evaluate(primary.FactorOrFormula, localVars);
                }
                else
                {
                    computedQty = sourceQty;
                }
            }
            else if (!string.IsNullOrWhiteSpace(current.Formula))
            {
                computedQty = AstFormulaEvaluator.Evaluate(current.Formula, variables);
            }

            if (computedQty.HasValue)
            {
                var rounded = Math.Round(computedQty.Value, 4, MidpointRounding.AwayFromZero);
                if (current.IsQuantityManual)
                {
                    if (Math.Abs(rounded - current.BaseQuantity) > 0.00001m)
                    {
                        current.HasPendingRecalcWarning = true;
                        current.SuggestedQuantity = rounded;
                    }
                    else
                    {
                        current.HasPendingRecalcWarning = false;
                        current.SuggestedQuantity = null;
                    }
                }
                else
                {
                    current.BaseQuantity = rounded;
                    current.HasPendingRecalcWarning = false;
                    current.SuggestedQuantity = null;
                }
            }
        }

        return orderedIds.Select(id => byId[id]).ToList();
    }
}
