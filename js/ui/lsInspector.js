/* ==========================================================================
   RouteLab — Beginner-Friendly Link-State (Dijkstra) Step Guide UI
   Shows ONE clear focused concept per step + live scrollable Dijkstra Table.
   ========================================================================== */
(function (global) {
  const RouteLab = (global.RouteLab = global.RouteLab || {});

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function edgeKey(a, b) {
    return a < b ? `${a}--${b}` : `${b}--${a}`;
  }

  class LSInspector {
    constructor(topbarEl, scrollEl, callbacks) {
      this.topbarEl = topbarEl;
      this.scrollEl = scrollEl;
      this.cb = callbacks; // { onSelectSource, onHoverVisual }
    }

    render(step) {
      this.lastStep = step;
      this._renderTopbar(step);
      this._renderBody(step);
      this._emitCanvasVisual(step);
    }

    _renderTopbar(step) {
      const nodeIds = step.nodeIds || [];
      const src = step.sourceId || nodeIds[0] || '';
      this.topbarEl.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span style="font-size:12.5px; font-weight:700; color:var(--ink-secondary);">Start From Router:</span>
          <div class="pill-row">
            ${nodeIds
              .map(
                (id) => `
                <button class="pill-btn ${id === src ? 'active' : ''}" data-ls-src="${esc(id)}">
                  ${esc(id)}
                </button>`
              )
              .join('')}
          </div>
        </div>
      `;

      this.topbarEl.querySelectorAll('[data-ls-src]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onSelectSource(btn.getAttribute('data-ls-src'));
        });
      });
    }

    _renderBody(step) {
      if (step.type === 'empty') {
        this.scrollEl.innerHTML = `<div class="empty-hint">${esc(step.description)}</div>`;
        return;
      }

      const isDone = step.type === 'done';
      let spotlightContent = '';

      // 1. Pick Closest Candidate Chips
      if (step.type === 'pick' && step.candidates) {
        spotlightContent = `
          <div class="visited-strip">
            <strong style="color:var(--orange-800);">Visited:</strong>
            ${step.visited
              .map(
                (id, i) =>
                  `<span class="set-badge ${i === step.visited.length - 1 ? 'is-newest' : ''}">${esc(id)}</span>`
              )
              .join('')}
          </div>
          <div style="font-size:12px; font-weight:700; color:var(--ink-muted); margin-bottom:8px;">
            Unvisited routers (pick the smallest cost):
          </div>
          <div class="cand-grid">
            ${step.candidates
              .map((c) => {
                const costStr = RouteLab.formatCost(c.cost);
                return `
                  <div class="cand-chip ${c.isWinner ? 'is-winner' : ''}" data-ls-cand="${esc(c.node)}">
                    <span>${esc(c.node)}: <strong>${costStr}</strong></span>
                    ${c.isWinner ? '<span class="winner-pill">CLOSEST ✓</span>' : ''}
                  </div>
                `;
              })
              .join('')}
          </div>
        `;
      }

      // 2. Single-Neighbor Comparison Box (Super Clear for Beginners!)
      if (step.type === 'check' && step.check) {
        const ch = step.check;
        const oldStr = RouteLab.formatCost(ch.oldCost);
        spotlightContent = `
          <div class="calc-box">
            <div class="calc-compare-grid">
              <div class="calc-side ${!ch.improved ? 'is-winner' : ''}">
                <div class="calc-side-label">Current Best to ${esc(ch.to)}</div>
                <div class="calc-side-math">
                  <span class="num-chip num-old">${oldStr}</span>
                  ${ch.oldPrev ? `<span style="font-size:12px; color:var(--ink-muted); font-weight:600;">via ${esc(ch.oldPrev)}</span>` : ''}
                </div>
              </div>
              <div class="calc-side ${ch.improved ? 'is-winner' : ''}">
                <div class="calc-side-label">New Path via ${esc(ch.from)}</div>
                <div class="calc-side-math">
                  <span class="num-chip num-settled" title="Best cost to ${ch.from}">D(${esc(ch.from)})=${ch.distW}</span>
                  <span>+</span>
                  <span class="num-chip num-link" title="Link cost (${ch.from}, ${ch.to})">link=${ch.edgeCost}</span>
                  <span>=</span>
                  <strong>${ch.candidateCost}</strong>
                </div>
              </div>
            </div>
            <div class="verdict-bar ${ch.improved ? 'is-improved' : ''}">
              <span>
                ${
                  ch.improved
                    ? `${ch.candidateCost} < ${oldStr}  →  Faster! Update ${esc(ch.to)} to ${ch.candidateCost} (via ${esc(ch.from)})`
                    : `${ch.candidateCost} ≥ ${oldStr}  →  Not faster. Keep ${esc(ch.to)} at ${oldStr}`
                }
              </span>
            </div>
          </div>
        `;
      }

      // 3. Done: Final Forwarding Table right inside Spotlight
      let forwardingCard = '';
      if (isDone && step.forwardingTable) {
        forwardingCard = `
          <div class="panel-card">
            <div class="panel-head">
              <h3 class="panel-title">Final Routing Table for Router ${esc(step.sourceId)}</h3>
              <span class="panel-sub">Hover any row to trace path on map</span>
            </div>
            <div class="table-scroll-x">
              <table class="clean-table">
                <thead>
                  <tr>
                    <th>Destination</th>
                    <th>Next Hop</th>
                    <th>Total Cost</th>
                    <th>Shortest Path</th>
                  </tr>
                </thead>
                <tbody>
                  ${step.forwardingTable
                    .map((row) => {
                      const pathStr = row.path.length ? row.path.join(' → ') : 'Unreachable';
                      return `
                        <tr class="row-clickable" data-trace-path="${esc(row.path.join(','))}">
                          <td><strong>${esc(row.dest)}</strong></td>
                          <td>${row.nextHop ? esc(row.nextHop) : '—'}</td>
                          <td><strong>${RouteLab.formatCost(row.cost)}</strong></td>
                          <td style="color:var(--orange-800); font-weight:700;">${esc(pathStr)}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }

      // 4. Clean Dijkstra Step-by-Step Table
      const otherNodes = step.nodeIds.filter((id) => id !== step.sourceId);
      const dijkstraTable = `
        <div class="panel-card">
          <div class="panel-head">
            <h3 class="panel-title">Dijkstra Progress Table (from ${esc(step.sourceId)})</h3>
            <span class="panel-sub">Format: cost, via</span>
          </div>
          <div class="table-scroll-x">
            <table class="clean-table">
              <thead>
                <tr>
                  <th>Step</th>
                  <th>Visited (N')</th>
                  ${otherNodes.map((v) => `<th>${esc(v)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${step.tableRows
                  .map((row, rIdx) => {
                    const prevVisited =
                      rIdx > 0 ? new Set(step.tableRows[rIdx - 1].visited) : new Set([step.sourceId]);
                    const updatedSet = new Set(row.updated || []);
                    const isLatestRow = rIdx === step.tableRows.length - 1;
                    return `
                      <tr>
                        <td><strong>${row.stepNum}</strong></td>
                        <td style="color:var(--orange-800); font-weight:800;">${esc(row.visited.join(', '))}</td>
                        ${otherNodes
                          .map((v) => {
                            if (prevVisited.has(v)) {
                              return `<td class="cell-done">✓</td>`;
                            }
                            const cell = row.cells[v];
                            const val =
                              cell && Number.isFinite(cell.cost) ? `${cell.cost}, ${cell.prev}` : '∞';
                            const lockedNow = rIdx > 0 && row.chosen === v;
                            const isActiveCheckCell =
                              isLatestRow && step.type === 'check' && step.check && step.check.to === v;
                            const cls = lockedNow
                              ? 'cell-locked'
                              : isActiveCheckCell || updatedSet.has(v)
                              ? 'cell-updated'
                              : '';
                            return `<td class="${cls}">${esc(val)}${lockedNow ? ' ★' : ''}</td>`;
                          })
                          .join('')}
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      this.scrollEl.innerHTML = `
        <div class="spotlight-card ${isDone ? 'is-done' : ''}">
          <div class="spotlight-top">
            <span class="step-badge">${esc(step.phaseLabel)}</span>
            <span style="font-family:var(--font-mono); font-size:12px; font-weight:700; color:var(--ink-secondary);">
              ${step.visited.length} / ${step.nodeIds.length} visited
            </span>
          </div>
          <div class="spotlight-body">
            <h2 class="spotlight-title">${esc(step.title)}</h2>
            <p class="spotlight-explain">${esc(step.description)}</p>
            ${spotlightContent}
          </div>
        </div>
        ${forwardingCard}
        ${dijkstraTable}
      `;

      this._bindEvents(step);
    }

    _bindEvents(step) {
      this.scrollEl.querySelectorAll('[data-ls-cand]').forEach((chip) => {
        const node = chip.getAttribute('data-ls-cand');
        const cand = (step.candidates || []).find((c) => c.node === node);
        chip.addEventListener('mouseenter', () => {
          const activeEdgeMap = {};
          if (cand && cand.prev) {
            activeEdgeMap[edgeKey(cand.prev, node)] = cand.isWinner ? '#10B981' : '#EA580C';
          }
          this._emitCanvasVisual(step, {
            activeEdgeMap,
            extraProvNodes: { [node]: cand && cand.isWinner ? '#10B981' : '#EA580C' }
          });
        });
        chip.addEventListener('mouseleave', () => this._emitCanvasVisual(step));
      });

      this.scrollEl.querySelectorAll('[data-trace-path]').forEach((tr) => {
        const path = (tr.getAttribute('data-trace-path') || '').split(',').filter(Boolean);
        tr.addEventListener('mouseenter', () => {
          if (path.length < 2) return;
          const activeEdgeMap = {};
          const extraProvNodes = {};
          for (let i = 0; i < path.length - 1; i++) {
            activeEdgeMap[edgeKey(path[i], path[i + 1])] = '#10B981';
          }
          for (const n of path) extraProvNodes[n] = '#10B981';
          this._emitCanvasVisual(step, { activeEdgeMap, extraProvNodes });
        });
        tr.addEventListener('mouseleave', () => this._emitCanvasVisual(step));
      });
    }

    _emitCanvasVisual(step, override) {
      const ov = override || {};
      const nodeBadges = {};
      const frontierNodes = [];
      const activeEdgeMap = Object.assign({}, ov.activeEdgeMap || {});
      const provenanceNodeMap = Object.assign({}, ov.extraProvNodes || {});
      let pulseEdgeKey = null;

      if (step.distMap) {
        const visitedSet = new Set(step.visited || []);
        for (const id of step.nodeIds) {
          const entry = step.distMap[id];
          if (id === step.sourceId) nodeBadges[id] = 'Start (0)';
          else if (entry) {
            nodeBadges[id] = `D=${RouteLab.formatCost(entry.cost)}`;
            if (!visitedSet.has(id) && Number.isFinite(entry.cost)) frontierNodes.push(id);
          }
        }
      }

      if (step.type === 'pick' && step.lockedEdge && !ov.activeEdgeMap) {
        activeEdgeMap[step.lockedEdge] = '#10B981';
      }

      if (step.type === 'check' && step.check && !ov.activeEdgeMap) {
        pulseEdgeKey = step.check.edgeKey;
        provenanceNodeMap[step.check.to] = step.check.improved ? '#EA580C' : '#D97706';
      }

      this.cb.onHoverVisual({
        sourceNodeId: step.sourceId,
        settledNodes: step.visited || [],
        frontierNodes,
        currentW: step.type === 'pick' || step.type === 'check' ? step.currentW : null,
        sptEdgeKeys: step.sptEdges || [],
        activeEdgeMap,
        pulseEdgeKey,
        provenanceNodeMap,
        nodeBadges
      });
    }
  }

  RouteLab.LSInspector = LSInspector;
})(window);
