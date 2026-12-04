/* ==========================================================================
   RouteLab — Distance Vector (Bellman-Ford) Step-by-Step Engine
   Produces a complete deterministic timeline of snapshots with full provenance
   (which neighbor's table cell supplied each candidate term).
   ========================================================================== */
(function (global) {
  const RouteLab = (global.RouteLab = global.RouteLab || {});

  function buildAdjacency(topology) {
    const adj = {};
    for (const n of topology.nodes) {
      adj[n.id] = [];
    }
    for (const e of topology.edges) {
      if (e.down) continue;
      if (!adj[e.from] || !adj[e.to]) continue;
      adj[e.from].push({ neighbor: e.to, cost: Number(e.cost), edgeId: e.id });
      adj[e.to].push({ neighbor: e.from, cost: Number(e.cost), edgeId: e.id });
    }
    for (const id of Object.keys(adj)) {
      adj[id].sort((a, b) => a.neighbor.localeCompare(b.neighbor));
    }
    return adj;
  }

  function cloneTables(tables) {
    const out = {};
    for (const u of Object.keys(tables)) {
      out[u] = {};
      for (const y of Object.keys(tables[u])) {
        out[u][y] = { ...tables[u][y] };
      }
    }
    return out;
  }

  /**
   * Computes the full Distance Vector simulation trace.
   * options:
   *  - poisonReverse: boolean (default false)
   *  - infinityCap: number | null (e.g., 16 for RIP mode, null/Infinity for pure math)
   *  - microStep: boolean (if true, emits individual calculation steps per router/dest)
   *  - maxRounds: number (default 18)
   *  - initialTables: optional pre-converged tables (for mid-simulation link failure demos!)
   */
  RouteLab.runDistanceVector = function (topology, options) {
    const opts = Object.assign(
      {
        poisonReverse: false,
        infinityCap: null,
        microStep: false,
        maxRounds: 18,
        initialTables: null
      },
      options || {}
    );

    const INF = opts.infinityCap ? Number(opts.infinityCap) : Infinity;
    const nodeIds = topology.nodes.map((n) => n.id).sort((a, b) => a.localeCompare(b));
    const adj = buildAdjacency(topology);
    const steps = [];

    if (nodeIds.length === 0) {
      return {
        steps: [
          {
            type: 'empty',
            round: 0,
            title: 'Add routers to begin',
            description: 'Use "+ Router" and "+ Link" on the canvas, or select a preset topology above.',
            nodeIds: [],
            tables: {},
            prevTables: {},
            received: {},
            calculations: {},
            changedRouters: [],
            packets: [],
            converged: false
          }
        ],
        converged: false,
        nodeIds: [],
        infThreshold: opts.infinityCap
      };
    }

    // ---- Step 0: Initialization ----
    let tables = {};
    if (opts.initialTables) {
      // Reconvergence mode: start from previous tables, but reflect updated direct links
      tables = cloneTables(opts.initialTables);
      for (const u of nodeIds) {
        if (!tables[u]) tables[u] = {};
        const directMap = new Map(adj[u].map((x) => [x.neighbor, x.cost]));
        for (const y of nodeIds) {
          if (u === y) {
            tables[u][y] = { cost: 0, nextHop: u };
          } else if (!tables[u][y]) {
            const c = directMap.has(y) ? Math.min(INF, directMap.get(y)) : INF;
            tables[u][y] = { cost: c, nextHop: directMap.has(y) ? y : null };
          } else {
            // If current nextHop is down or direct link changed, adjust immediately
            const nh = tables[u][y].nextHop;
            if (nh && !directMap.has(nh)) {
              const directFallback = directMap.has(y) ? Math.min(INF, directMap.get(y)) : INF;
              tables[u][y] = {
                cost: directFallback,
                nextHop: directMap.has(y) ? y : null
              };
            } else if (nh === y && directMap.has(y)) {
              tables[u][y] = { cost: Math.min(INF, directMap.get(y)), nextHop: y };
            }
          }
        }
      }
    } else {
      for (const u of nodeIds) {
        tables[u] = {};
        const directMap = new Map(adj[u].map((x) => [x.neighbor, x.cost]));
        for (const y of nodeIds) {
          if (u === y) {
            tables[u][y] = { cost: 0, nextHop: u };
          } else if (directMap.has(y)) {
            const c = Math.min(INF, directMap.get(y));
            tables[u][y] = { cost: c, nextHop: c >= INF ? null : y };
          } else {
            tables[u][y] = { cost: INF, nextHop: null };
          }
        }
      }
    }

    steps.push({
      type: 'init',
      round: 0,
      phaseLabel: 'Round 0 · Init',
      title: opts.initialTables
        ? 'Link Change Detected — Initial Reconvergence State'
        : 'Initialize Direct-Link Distance Vectors',
      description: opts.initialTables
        ? 'Routers detect the updated direct link costs locally before exchanging new distance vectors with neighbors.'
        : 'Each router knows only the cost to itself (0) and to its directly attached neighbors. All other destinations begin at ∞.',
      nodeIds,
      adj,
      tables: cloneTables(tables),
      prevTables: cloneTables(tables),
      received: {},
      calculations: {},
      changedRouters: [],
      packets: [],
      focusRouter: nodeIds[0],
      focusDest: null,
      converged: false
    });

    // ---- Iterative Rounds ----
    let converged = false;

    for (let round = 1; round <= opts.maxRounds; round++) {
      const prevTables = cloneTables(tables);

      // 1. Exchange Phase: every router sends its vector to every direct neighbor
      const received = {};
      const packets = [];
      for (const u of nodeIds) {
        received[u] = {};
      }

      for (const sender of nodeIds) {
        for (const edge of adj[sender]) {
          const receiver = edge.neighbor;
          const sentVector = {};
          for (const dest of nodeIds) {
            const entry = prevTables[sender][dest];
            const poisoned =
              opts.poisonReverse &&
              dest !== sender &&
              dest !== receiver &&
              entry.nextHop === receiver &&
              entry.cost < INF;

            sentVector[dest] = {
              value: poisoned ? INF : entry.cost,
              trueValue: entry.cost,
              poisoned
            };
          }
          received[receiver][sender] = {
            from: sender,
            linkCost: edge.cost,
            vector: sentVector
          };
          packets.push({
            from: sender,
            to: receiver,
            label: sender
          });
        }
      }

      steps.push({
        type: 'exchange',
        round,
        phaseLabel: `Round ${round} · Exchange`,
        title: `Routers Broadcast Distance Vectors to Neighbors`,
        description: opts.poisonReverse
          ? `Every router sends its Round ${round - 1} distance vector over active links (Poison Reverse active: routes learned via a neighbor are advertised back as ∞).`
          : `Every router sends a copy of its Round ${round - 1} distance vector to each directly connected neighbor.`,
        nodeIds,
        adj,
        tables: cloneTables(prevTables),
        prevTables: cloneTables(prevTables),
        received,
        calculations: {},
        changedRouters: [],
        packets,
        focusRouter: nodeIds[0],
        focusDest: null,
        converged: false
      });

      // 2. Bellman-Ford Calculation Phase
      const nextTables = cloneTables(prevTables);
      const calculations = {};
      const changedRouters = [];

      for (const u of nodeIds) {
        calculations[u] = {};
        let routerChanged = false;
        const neighbors = adj[u];

        for (const y of nodeIds) {
          if (u === y) {
            nextTables[u][y] = { cost: 0, nextHop: u };
            calculations[u][y] = {
              dest: y,
              isSelf: true,
              prevCost: 0,
              prevNextHop: u,
              newCost: 0,
              newNextHop: u,
              changed: false,
              candidates: []
            };
            continue;
          }

          const prevEntry = prevTables[u][y];
          const candidates = [];

          for (const edge of neighbors) {
            const v = edge.neighbor;
            const rec = received[u][v];
            const recCell = rec ? rec.vector[y] : { value: INF, poisoned: false, trueValue: INF };
            const neighborCost = recCell.value;
            const total =
              neighborCost >= INF || !Number.isFinite(neighborCost)
                ? INF
                : Math.min(INF, edge.cost + neighborCost);

            candidates.push({
              via: v,
              linkCost: edge.cost,
              neighborCost,
              poisoned: Boolean(recCell.poisoned),
              total,
              isWinner: false
            });
          }

          // Find minimum cost across all candidates
          let bestCost = INF;
          let bestVia = null;

          for (const cand of candidates) {
            if (cand.total < bestCost) {
              bestCost = cand.total;
              bestVia = cand.via;
            } else if (
              cand.total === bestCost &&
              bestCost < INF &&
              cand.via === prevEntry.nextHop
            ) {
              // Prefer keeping existing nextHop on tie to avoid route flapping
              bestVia = cand.via;
            }
          }

          if (bestCost >= INF) {
            bestCost = INF;
            bestVia = null;
          }

          for (const cand of candidates) {
            cand.isWinner = bestVia !== null && cand.via === bestVia;
          }

          const changed = bestCost !== prevEntry.cost || bestVia !== prevEntry.nextHop;
          if (changed) routerChanged = true;

          nextTables[u][y] = { cost: bestCost, nextHop: bestVia };
          calculations[u][y] = {
            dest: y,
            isSelf: false,
            prevCost: prevEntry.cost,
            prevNextHop: prevEntry.nextHop,
            newCost: bestCost,
            newNextHop: bestVia,
            changed,
            candidates
          };
        }

        if (routerChanged) changedRouters.push(u);
      }

      if (opts.microStep) {
        // Emit progressive per-router micro-steps so users can watch each router compute one by one
        const progressiveTables = cloneTables(prevTables);
        for (const u of nodeIds) {
          for (const y of nodeIds) {
            if (u === y) continue;
            const calc = calculations[u][y];
            progressiveTables[u][y] = { cost: calc.newCost, nextHop: calc.newNextHop };
            steps.push({
              type: 'compute-micro',
              round,
              phaseLabel: `Round ${round} · Compute ${u}→${y}`,
              title: `Router ${u} Computes Min Cost to ${y}`,
              description: calc.changed
                ? `Router ${u} evaluates all neighbor options for ${y} and updates D_${u}(${y}) from ${RouteLab.formatCost(calc.prevCost, opts.infinityCap)} to ${RouteLab.formatCost(calc.newCost, opts.infinityCap)} via ${calc.newNextHop || '—'}.`
                : `Router ${u} evaluates all neighbor options for ${y}; D_${u}(${y}) stays ${RouteLab.formatCost(calc.newCost, opts.infinityCap)}${calc.newNextHop ? ' via ' + calc.newNextHop : ''}.`,
              nodeIds,
              adj,
              tables: cloneTables(progressiveTables),
              prevTables: cloneTables(prevTables),
              received,
              calculations,
              changedRouters: calc.changed ? [u] : [],
              packets: [],
              focusRouter: u,
              focusDest: y,
              converged: false
            });
          }
        }
      }

      const isConvergedThisRound = changedRouters.length === 0;
      steps.push({
        type: isConvergedThisRound ? 'converged' : 'compute',
        round,
        phaseLabel: isConvergedThisRound
          ? `Round ${round} · Converged`
          : `Round ${round} · Bellman-Ford`,
        title: isConvergedThisRound
          ? `Network Converged After ${round - 1} Effective Round${round - 1 === 1 ? '' : 's'}!`
          : `Bellman-Ford Min Calculation (${changedRouters.length} Router${changedRouters.length === 1 ? '' : 's'} Updated)`,
        description: isConvergedThisRound
          ? `Every router recalculated D_u(y) = min_v { c(u,v) + D_v(y) } and no entry changed. Routing tables are stable!`
          : `Routers ${changedRouters.join(', ')} found better routes using the received neighbor vectors. Hover or click any calculation term to illuminate its source cell and link.`,
        nodeIds,
        adj,
        tables: cloneTables(nextTables),
        prevTables: cloneTables(prevTables),
        received,
        calculations,
        changedRouters,
        packets: [],
        focusRouter: changedRouters[0] || nodeIds[0],
        focusDest: null,
        converged: isConvergedThisRound
      });

      tables = nextTables;
      if (isConvergedThisRound) {
        converged = true;
        break;
      }
    }

    if (!converged) {
      steps.push({
        type: 'limit',
        round: opts.maxRounds,
        phaseLabel: `Stopped · Round ${opts.maxRounds}`,
        title: `Reached Max Round Cap (${opts.maxRounds} Rounds)`,
        description:
          'Tables are still changing (classic Count-to-Infinity or very deep topology). Try enabling Poison Reverse or setting RIP Infinity = 16.',
        nodeIds,
        adj,
        tables: cloneTables(tables),
        prevTables: cloneTables(tables),
        received: steps[steps.length - 1].received || {},
        calculations: steps[steps.length - 1].calculations || {},
        changedRouters: [],
        packets: [],
        focusRouter: nodeIds[0],
        focusDest: null,
        converged: false
      });
    }

    return {
      steps,
      converged,
      nodeIds,
      infThreshold: opts.infinityCap
    };
  };
})(window);
