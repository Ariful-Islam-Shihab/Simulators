/* ==========================================================================
   RouteLab — Pure Step-by-Step Dijkstra (Link-State) Engine
   Beginner-friendly granularity:
     1. Initialize from source router
     2. Pick closest unvisited router w
     3. Check ONE unvisited neighbor of w at a time (clear side-by-side compare)
     4. Show final Shortest-Path Tree & Forwarding Table
   ========================================================================== */
(function (global) {
  const RouteLab = (global.RouteLab = global.RouteLab || {});

  function buildAdjacency(topology) {
    const adj = {};
    for (const n of topology.nodes) adj[n.id] = [];
    for (const e of topology.edges) {
      if (e.down) continue;
      if (!adj[e.from] || !adj[e.to]) continue;
      adj[e.from].push({ neighbor: e.to, cost: Number(e.cost) });
      adj[e.to].push({ neighbor: e.from, cost: Number(e.cost) });
    }
    for (const id of Object.keys(adj)) {
      adj[id].sort((a, b) => a.neighbor.localeCompare(b.neighbor));
    }
    return adj;
  }

  function edgeKey(a, b) {
    return a < b ? `${a}--${b}` : `${b}--${a}`;
  }

  function cloneDistMap(D, prev) {
    const out = {};
    for (const k of Object.keys(D)) {
      out[k] = { cost: D[k], prev: prev[k] };
    }
    return out;
  }

  function cloneRows(rows) {
    return rows.map((r) => ({
      stepNum: r.stepNum,
      visited: [...r.visited],
      chosen: r.chosen,
      cells: { ...r.cells },
      updated: [...r.updated]
    }));
  }

  function reconstructPath(source, dest, prev) {
    if (dest === source) return [source];
    if (!prev[dest]) return [];
    const path = [];
    let cur = dest;
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      path.push(cur);
      if (cur === source) break;
      cur = prev[cur];
    }
    return path[path.length - 1] === source ? path.reverse() : [];
  }

  RouteLab.runLinkState = function (topology, sourceId) {
    const nodeIds = topology.nodes.map((n) => n.id).sort((a, b) => a.localeCompare(b));
    const adj = buildAdjacency(topology);
    const steps = [];

    if (nodeIds.length === 0) {
      return {
        steps: [
          {
            type: 'empty',
            phaseLabel: 'Empty Network',
            title: 'Add routers to get started',
            description: 'Click "+ Add Router" on the left or choose an example network from the top menu.',
            nodeIds: [],
            sourceId: null,
            visited: [],
            distMap: {},
            tableRows: [],
            sptEdges: []
          }
        ],
        nodeIds: [],
        sourceId: null
      };
    }

    const source = nodeIds.includes(sourceId) ? sourceId : nodeIds[0];
    const D = {};
    const prev = {};
    const visited = [source];
    const visitedSet = new Set([source]);
    const sptEdges = [];
    const tableRows = [];

    for (const v of nodeIds) {
      D[v] = v === source ? 0 : Infinity;
      prev[v] = v === source ? source : null;
    }

    const initUpdated = [];
    for (const edge of adj[source]) {
      D[edge.neighbor] = edge.cost;
      prev[edge.neighbor] = source;
      initUpdated.push(edge.neighbor);
    }

    const snap0 = cloneDistMap(D, prev);
    tableRows.push({
      stepNum: 0,
      visited: [...visited],
      chosen: source,
      cells: snap0,
      updated: [...initUpdated]
    });

    steps.push({
      type: 'init',
      phaseLabel: 'Start · Initialization',
      title: `Start at Source Router ${source}`,
      description:
        initUpdated.length > 0
          ? `Mark ${source} as visited with distance 0. Set direct neighbor costs (${initUpdated.map((n) => `${n}=${D[n]}`).join(', ')}); all other routers start at ∞.`
          : `Mark ${source} as visited with distance 0. Router ${source} currently has no links.`,
      nodeIds,
      sourceId: source,
      visited: [...visited],
      currentW: source,
      distMap: snap0,
      tableRows: cloneRows(tableRows),
      sptEdges: [...sptEdges]
    });

    let round = 1;
    while (visited.length < nodeIds.length) {
      const candidates = nodeIds
        .filter((v) => !visitedSet.has(v))
        .map((v) => ({ node: v, cost: D[v], prev: prev[v] }));

      let best = null;
      for (const c of candidates) {
        if (c.cost < Infinity && (!best || c.cost < best.cost)) {
          best = c;
        }
      }
      if (!best) break;

      const w = best.node;
      visited.push(w);
      visitedSet.add(w);
      if (prev[w]) sptEdges.push(edgeKey(prev[w], w));

      // Step A: Pick closest unvisited router
      steps.push({
        type: 'pick',
        round,
        phaseLabel: `Round ${round} · Pick Closest`,
        title: `Lock Router ${w} (Closest Unvisited, Cost = ${D[w]})`,
        description: `Among all unvisited routers, ${w} has the smallest distance (${D[w]} via ${prev[w]}). Add ${w} to the settled set and lock link (${prev[w]}, ${w}).`,
        nodeIds,
        sourceId: source,
        visited: [...visited],
        currentW: w,
        lockedEdge: prev[w] ? edgeKey(prev[w], w) : null,
        candidates: candidates.map((c) => ({ ...c, isWinner: c.node === w })),
        distMap: cloneDistMap(D, prev),
        tableRows: cloneRows(tableRows),
        sptEdges: [...sptEdges]
      });

      // Step B: Check ONE unvisited neighbor of w at a time
      const unvisitedNeighbors = adj[w].filter((e) => !visitedSet.has(e.neighbor));
      const updatedThisRound = [];

      if (unvisitedNeighbors.length === 0) {
        const snap = cloneDistMap(D, prev);
        tableRows.push({
          stepNum: round,
          visited: [...visited],
          chosen: w,
          cells: snap,
          updated: []
        });
      } else {
        // Add an evolving row for this round so the table updates right as each neighbor is checked
        const roundRow = {
          stepNum: round,
          visited: [...visited],
          chosen: w,
          cells: cloneDistMap(D, prev),
          updated: []
        };
        tableRows.push(roundRow);

        for (let i = 0; i < unvisitedNeighbors.length; i++) {
          const edge = unvisitedNeighbors[i];
          const v = edge.neighbor;
          const oldCost = D[v];
          const oldPrev = prev[v];
          const newCandidate = D[w] + edge.cost;
          const improved = newCandidate < oldCost;

          if (improved) {
            D[v] = newCandidate;
            prev[v] = w;
            updatedThisRound.push(v);
          }

          roundRow.cells = cloneDistMap(D, prev);
          roundRow.updated = [...updatedThisRound];

          steps.push({
            type: 'check',
            round,
            phaseLabel: `Round ${round} · Check ${w} → ${v}`,
            title: `Can we reach ${v} faster through ${w}?`,
            description: improved
              ? `Yes! Going via ${w} costs ${D[w]} + ${edge.cost} = ${newCandidate}, which beats the old cost (${RouteLab.formatCost(oldCost)}). Update D(${v}) to ${newCandidate}.`
              : `No. Going via ${w} costs ${D[w]} + ${edge.cost} = ${newCandidate}, which is not smaller than the current best (${RouteLab.formatCost(oldCost)}).`,
            nodeIds,
            sourceId: source,
            visited: [...visited],
            currentW: w,
            check: {
              from: w,
              to: v,
              distW: D[w],
              edgeCost: edge.cost,
              candidateCost: newCandidate,
              oldCost,
              oldPrev,
              newCost: D[v],
              newPrev: prev[v],
              improved,
              edgeKey: edgeKey(w, v)
            },
            distMap: cloneDistMap(D, prev),
            tableRows: cloneRows(tableRows),
            sptEdges: [...sptEdges]
          });
        }
      }

      round++;
    }

    const forwardingTable = nodeIds.map((dest) => {
      if (dest === source) {
        return { dest, nextHop: source, cost: 0, path: [source] };
      }
      const path = reconstructPath(source, dest, prev);
      return {
        dest,
        nextHop: path.length >= 2 ? path[1] : null,
        cost: D[dest],
        path
      };
    });

    steps.push({
      type: 'done',
      phaseLabel: 'Complete · Shortest Paths',
      title: `All Shortest Paths Found from Router ${source}!`,
      description: `Hover or click any row in the Final Routing Table below to highlight that exact path on the network map.`,
      nodeIds,
      sourceId: source,
      visited: [...visited],
      currentW: null,
      distMap: cloneDistMap(D, prev),
      tableRows: cloneRows(tableRows),
      sptEdges: [...sptEdges],
      forwardingTable,
      converged: true
    });

    return { steps, nodeIds, sourceId: source };
  };
})(window);
