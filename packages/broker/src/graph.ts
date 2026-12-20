import type { CapabilityRequest } from "@intentos/contracts";

export class GraphError extends Error {
  readonly kind: "duplicate" | "missing_dependency" | "cycle";
  constructor(message: string, kind: "duplicate" | "missing_dependency" | "cycle") {
    super(message);
    this.kind = kind;
  }
}

export function topologicalOrder(requests: CapabilityRequest[]): CapabilityRequest[] {
  const byId = new Map<string, CapabilityRequest>();
  for (const req of requests) {
    if (byId.has(req.id)) throw new GraphError(`Request id "${req.id}" appears twice.`, "duplicate");
    byId.set(req.id, req);
  }
  for (const req of requests) {
    for (const dep of req.dependsOn) {
      if (!byId.has(dep)) throw new GraphError(`Request "${req.id}" depends on "${dep}", which is not in this run.`, "missing_dependency");
      if (dep === req.id) throw new GraphError(`Request "${req.id}" depends on itself.`, "cycle");
    }
  }
  const indegree = new Map(requests.map((r) => [r.id, r.dependsOn.length]));
  const dependents = new Map<string, string[]>();
  for (const req of requests) for (const dep of req.dependsOn) dependents.set(dep, [...(dependents.get(dep) ?? []), req.id]);
  const ready = requests.filter((r) => r.dependsOn.length === 0).map((r) => r.id).sort();
  const order: CapabilityRequest[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    order.push(byId.get(id)!);
    for (const next of (dependents.get(id) ?? []).sort()) {
      const left = indegree.get(next)! - 1;
      indegree.set(next, left);
      if (left === 0) ready.push(next);
    }
    ready.sort();
  }
  if (order.length !== requests.length) {
    const stuck = requests.filter((r) => !order.includes(r)).map((r) => r.id).sort();
    throw new GraphError(`Requests ${stuck.join(", ")} form a dependency cycle.`, "cycle");
  }
  return order;
}

export function descendants(requests: CapabilityRequest[], id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const r of requests) if (r.dependsOn.includes(cur) && !out.has(r.id)) {
      out.add(r.id);
      stack.push(r.id);
    }
  }
  return out;
}

