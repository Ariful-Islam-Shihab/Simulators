/* ==========================================================================
   RouteLab — Calm, Beginner-Friendly Distance Vector (Bellman-Ford) UI
   Shows ONE destination calculation at a time with vivid cross-linked
   lighting between Neighbor Tables, Formula Rows, and Graph Edges.
   ========================================================================== */
(function (global) {
  const RouteLab = (global.RouteLab = global.RouteLab || {});

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function edgeKey(a, b) {
    return a < b ? `${a}--${b}` : `${b}--${a}`;
  }

  class DVInspector {
    constructor(topbarEl, scrollEl, callbacks) {
      this.topbarEl = topbarEl;
      this.scrollEl = scrollEl;
      this.cb = callbacks; // { onSelectRouter, onHoverVisual }
      this.viewAll = false;
      this.selectedDest = null;
    }

    render(step, state) {
      this.lastStep = step;
      this.lastState = state;
      const nodeIds = step.nodeIds || [];
      const activeRouter =
        state.dvFocusRouter && nodeIds.includes(state.dvFocusRouter)
          ? state.dvFocusRouter
          : step.focusRouter || nodeIds[0];

      const destList = nodeIds.filter((id) => id !== activeRouter);
      let activeDest =
        this.selectedDest && destList.includes(this.selectedDest)
          ? this.selectedDest
          : this._pickBestDest(step, activeRouter, destList);

      this.currentRouter = activeRouter;
      this.currentDest = activeDest;

      this._renderTopbar(step, activeRouter);
      this._renderBody(step, activeRouter, activeDest);
      this._emitCanvasVisual(step, activeRouter, activeDest, null);
    }

    _pickBestDest(step, router, destList) {
      const calcs = step.calculations && step.calculations[router];
      if (!calcs) return destList[0] || null;
      const changed = destList.find((d) => calcs[d] && calcs[d].changed);
      return changed || destList[0] || null;
    }

    _renderTopbar(step, activeRouter) {
      const changedSet = new Set(step.changedRouters || []);
      this.topbarEl.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span style="font-size:12.5px; font-weight:700; color:var(--ink-secondary);">Inspect Router:</span>
          <div class="pill-row">
            ${step.nodeIds
              .map((id) => {
                const isAct = !this.viewAll && id === activeRouter;
                const ch = changedSet.has(id);
                return `
                  <button class="pill-btn ${isAct ? 'active' : ''}" data-dv-router="${esc(id)}">
                    ${esc(id)}
                    ${ch ? '<span class="pill-dot" title="Updated this round"></span>' : ''}
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
        <button id="btn-dv-all" class="btn ${this.viewAll ? 'btn-active' : 'btn-soft'}" style="padding:5px 11px; font-size:12px;">
          ${this.viewAll ? '← Back to Calculation' : 'All Routers'}
        </button>
      `;

      this.topbarEl.querySelectorAll('[data-dv-router]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.viewAll = false;
          this.selectedDest = null;
          this.cb.onSelectRouter(btn.getAttribute('data-dv-router'));
        });
      });

      this.topbarEl.querySelector('#btn-dv-all').addEventListener('click', () => {
        this.viewAll = !this.viewAll;
        this.render(this.lastStep, this.lastState);
      });
    }

    _renderBody(step, activeRouter, activeDest) {
      if (step.type === 'empty') {
        this.scrollEl.innerHTML = `<div class="empty-hint">${esc(step.description)}</div>`;
        return;
      }

      const isDone = Boolean(step.converged);

      // ---- Optional All-Routers Overview ----
      if (this.viewAll) {
        const changedSet = new Set(step.changedRouters || []);
        this.scrollEl.innerHTML = `
          <div class="spotlight-card ${isDone ? 'is-done' : ''}">
            <div class="spotlight-top">
              <span class="step-badge">${esc(step.phaseLabel)}</span>
              <span style="font-size:12px; color:var(--ink-secondary); font-weight:600;">Click any router to see its step-by-step math</span>
            </div>
            <div class="spotlight-body">
              <div class="all-routers-grid">
                ${step.nodeIds
                  .map((u) => {
                    const tbl = step.tables[u] || {};
                    const prevTbl = step.prevTables[u] || tbl;
                    const ch = changedSet.has(u);
                    return `
                      <div class="panel-card" data-open-router="${esc(u)}" style="cursor:pointer;">
                        <div class="panel-head" style="padding:8px 12px;">
                          <span class="panel-title">Router ${esc(u)}</span>
                          <span style="font-size:11px; font-family:var(--font-mono); color:${ch ? 'var(--orange-600)' : 'var(--ink-muted)'}; font-weight:700;">
                            ${ch ? 'Updated ★' : 'Inspect →'}
                          </span>
                        </div>
                        <table class="clean-table">
                          <thead><tr><th>To</th><th>Cost</th><th>Via</th></tr></thead>
                          <tbody>
                            ${step.nodeIds
                              .map((d) => {
                                const e = tbl[d] || { cost: Infinity, nextHop: null };
                                const p = prevTbl[d] || e;
                                const cellCh =
                                  step.type !== 'init' &&
                                  step.type !== 'exchange' &&
                                  (e.cost !== p.cost || e.nextHop !== p.nextHop);
                                return `
                                  <tr>
                                    <td><strong>${esc(d)}</strong></td>
                                    <td class="${cellCh ? 'cell-updated' : ''}">${RouteLab.formatCost(e.cost)}</td>
                                    <td>${e.nextHop || '—'}</td>
                                  </tr>
                                `;
                              })
                              .join('')}
                          </tbody>
                        </table>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          </div>
        `;
        this.scrollEl.querySelectorAll('[data-open-router]').forEach((card) => {
          card.addEventListener('click', () => {
            this.viewAll = false;
            this.selectedDest = null;
            this.cb.onSelectRouter(card.getAttribute('data-open-router'));
          });
        });
        return;
      }

      // ---- Single-Router Focused View ----
      const received = (step.received && step.received[activeRouter]) || {};
      const neighborIds = Object.keys(received).sort((a, b) => a.localeCompare(b));
      const calcs = step.calculations && step.calculations[activeRouter];
      const hasCalcs = Boolean(calcs && Object.keys(calcs).length > 0 && activeDest && calcs[activeDest]);

      let spotlightBody = '';

      // 1. Received Neighbor Tables (shown in Exchange & Compute steps)
      if (step.type !== 'init') {
        spotlightBody += `
          <div style="margin-bottom:14px;">
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
              <strong style="font-size:12.5px; color:var(--ink-secondary);">
                Tables received by Router ${esc(activeRouter)} from its neighbors:
              </strong>
              ${
                hasCalcs
                  ? `<span style="font-size:11.5px; color:var(--ink-muted);">Glowing cells feed the formula below</span>`
                  : ''
              }
            </div>
            ${
              neighborIds.length === 0
                ? `<div class="empty-hint">Router ${esc(activeRouter)} has no connected neighbors yet.</div>`
                : `<div class="nbr-cards-grid">
                    ${neighborIds
                      .map((nbrId) => {
                        const rec = received[nbrId];
                        const pal = RouteLab.getNodeColor(nbrId, step.nodeIds);
                        return `
                          <div class="nbr-card" data-nbr-card="${esc(nbrId)}" style="--prov-color:${pal.color}; --prov-bg:${pal.bg};">
                            <div class="nbr-card-head">
                              <span class="nbr-name">
                                <span class="nbr-dot"></span>
                                ${esc(nbrId)}'s Table
                              </span>
                              <span class="num-chip num-link" style="font-size:11px; padding:1px 6px;">
                                link=${rec.linkCost}
                              </span>
                            </div>
                            <div class="nbr-rows">
                              ${step.nodeIds
                                .map((dest) => {
                                  const val = RouteLab.formatCost(rec.vector[dest].value);
                                  const lit = hasCalcs && dest === activeDest;
                                  return `
                                    <div class="nbr-cell ${lit ? 'is-source-lit' : ''}" data-nbr-cell="${esc(nbrId)}|${esc(dest)}">
                                      <span>→${esc(dest)}</span>
                                      <strong>${val}</strong>
                                    </div>
                                  `;
                                })
                                .join('')}
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
            }
          </div>
        `;
      }

      // 2. Single-Destination Minimum Calculation (Calm & Crystal Clear!)
      if (hasCalcs) {
        const dests = step.nodeIds.filter((d) => d !== activeRouter);
        const calc = calcs[activeDest];
        const oldStr = RouteLab.formatCost(calc.prevCost);
        const newStr = RouteLab.formatCost(calc.newCost);

        spotlightBody += `
          <div class="calc-box">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
              <strong style="font-size:13px; color:var(--ink-primary);">
                Find shortest cost from ${esc(activeRouter)} to:
              </strong>
              <div class="pill-row">
                ${dests
                  .map((d) => {
                    const ch = calcs[d] && calcs[d].changed;
                    return `
                      <button class="pill-btn ${d === activeDest ? 'active' : ''}" data-pick-dest="${esc(d)}" style="padding:3px 10px;">
                        ${esc(d)} ${ch ? '<span class="pill-dot"></span>' : ''}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div class="dv-options-list">
              ${
                calc.candidates.length === 0
                  ? `<div class="empty-hint">No neighbors to route through (cost remains ∞).</div>`
                  : calc.candidates
                      .map((cand) => {
                        const pal = RouteLab.getNodeColor(cand.via, step.nodeIds);
                        const nVal = RouteLab.formatCost(cand.neighborCost);
                        const tVal = RouteLab.formatCost(cand.total);
                        return `
                          <div class="dv-option-row ${cand.isWinner ? 'is-winner' : ''}"
                               data-opt-via="${esc(cand.via)}"
                               style="--prov-color:${pal.color}; --prov-bg:${pal.bg};">
                            <div class="dv-option-math">
                              <strong style="color:${pal.color};">Via ${esc(cand.via)}:</strong>
                              <span class="num-chip num-link" title="Direct link cost (${activeRouter}–${cand.via})">link ${cand.linkCost}</span>
                              <span>+</span>
                              <span class="num-chip num-nbr" title="Taken from ${cand.via}'s table (${cand.via}→${activeDest})">${esc(cand.via)}→${esc(activeDest)} = ${nVal}</span>
                              <span>=</span>
                              <strong style="font-size:15px;">${tVal}</strong>
                            </div>
                            ${cand.isWinner ? '<span class="winner-pill">SMALLEST ✓</span>' : ''}
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>

            <div class="verdict-bar ${calc.changed ? 'is-improved' : ''}">
              <span>
                ${
                  calc.changed
                    ? `Updated! ${esc(activeRouter)} → ${esc(activeDest)} improves from ${oldStr} to ${newStr} (via ${esc(calc.newNextHop)})`
                    : `No change: ${esc(activeRouter)} → ${esc(activeDest)} stays ${newStr}${calc.newNextHop ? ' (via ' + esc(calc.newNextHop) + ')' : ''}`
                }
              </span>
            </div>
          </div>
        `;
      }

      // 3. Clean Routing Table for the Focused Router
      const curTable = step.tables[activeRouter] || {};
      const prevTable = step.prevTables[activeRouter] || curTable;

      const routingTableCard = `
        <div class="panel-card">
          <div class="panel-head">
            <h3 class="panel-title">Router ${esc(activeRouter)}'s Distance Table (Round ${step.round})</h3>
            <span class="panel-sub">${hasCalcs ? 'Click any row to see its calculation' : 'Direct neighbors & costs'}</span>
          </div>
          <div class="table-scroll-x">
            <table class="clean-table">
              <thead>
                <tr>
                  <th>Destination</th>
                  <th>Best Cost</th>
                  <th>Next Hop</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                ${step.nodeIds
                  .map((dest) => {
                    const entry = curTable[dest] || { cost: Infinity, nextHop: null };
                    const prev = prevTable[dest] || entry;
                    const changed =
                      step.type !== 'init' &&
                      step.type !== 'exchange' &&
                      (entry.cost !== prev.cost || entry.nextHop !== prev.nextHop);
                    const isSelf = dest === activeRouter;
                    const isFocusRow = hasCalcs && dest === activeDest;
                    return `
                      <tr class="${isFocusRow ? 'row-focus' : ''} ${!isSelf && hasCalcs ? 'row-clickable' : ''}" data-row-dest="${esc(dest)}">
                        <td><strong>${esc(dest)}</strong></td>
                        <td class="${changed ? 'cell-updated' : ''}">
                          ${changed ? `<span class="old-strike">${RouteLab.formatCost(prev.cost)}</span>${RouteLab.formatCost(entry.cost)}` : RouteLab.formatCost(entry.cost)}
                        </td>
                        <td>${entry.nextHop ? esc(entry.nextHop) : '—'}</td>
                        <td style="color:${changed ? 'var(--orange-700)' : 'var(--ink-muted)'}; font-weight:${changed ? 700 : 500};">
                          ${isSelf ? 'Self' : changed ? 'Improved ★' : Number.isFinite(entry.cost) ? 'Known' : 'Not reached yet'}
                        </td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      // Beginner-friendly title & description
      let friendlyTitle = step.title;
      let friendlyDesc = step.description;
      if (step.type === 'init') {
        friendlyTitle = `Round 0: Router ${activeRouter} Starts With Its Direct Links`;
        friendlyDesc = `Before talking to anyone, Router ${activeRouter} only knows the cost to itself (0) and its directly connected links.`;
      } else if (step.type === 'exchange') {
        friendlyTitle = `Round ${step.round}: Router ${activeRouter} Receives Neighbor Tables`;
        friendlyDesc = `Every router sends a copy of its distance table to its direct neighbors. Click "Next →" to see how ${activeRouter} calculates new shortest paths using these tables.`;
      } else if (step.type === 'compute') {
        friendlyTitle = `Round ${step.round}: Router ${activeRouter} Picks the Smallest Cost`;
        friendlyDesc = `Hover any option below to light up which neighbor table and link each number came from.`;
      }

      this.scrollEl.innerHTML = `
        <div class="spotlight-card ${isDone ? 'is-done' : ''}">
          <div class="spotlight-top">
            <span class="step-badge">${esc(step.phaseLabel)}</span>
            <span style="font-size:12px; font-weight:700; color:var(--ink-secondary);">
              ${isDone ? 'Converged ✓' : `Router ${esc(activeRouter)}`}
            </span>
          </div>
          <div class="spotlight-body">
            <h2 class="spotlight-title">${esc(friendlyTitle)}</h2>
            <p class="spotlight-explain">${esc(friendlyDesc)}</p>
            ${spotlightBody}
          </div>
        </div>
        ${routingTableCard}
      `;

      this._bindEvents(step, activeRouter, activeDest);
    }

    _bindEvents(step, activeRouter, activeDest) {
      // Destination selector buttons
      this.scrollEl.querySelectorAll('[data-pick-dest]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedDest = btn.getAttribute('data-pick-dest');
          this.render(this.lastStep, this.lastState);
        });
      });

      // Clicking routing table row switches destination calculation
      this.scrollEl.querySelectorAll('[data-row-dest]').forEach((tr) => {
        tr.addEventListener('click', () => {
          const d = tr.getAttribute('data-row-dest');
          if (d === activeRouter || !step.calculations || !step.calculations[activeRouter]) return;
          this.selectedDest = d;
          this.render(this.lastStep, this.lastState);
        });
      });

      // Hovering a Bellman-Ford option row lights up EXACT neighbor table card + cell + graph edge!
      this.scrollEl.querySelectorAll('[data-opt-via]').forEach((row) => {
        const via = row.getAttribute('data-opt-via');
        row.addEventListener('mouseenter', () => {
          this._highlightNeighbor(via, activeDest);
          this._emitCanvasVisual(step, activeRouter, activeDest, via);
        });
        row.addEventListener('mouseleave', () => {
          this._highlightNeighbor(null, activeDest);
          this._emitCanvasVisual(step, activeRouter, activeDest, null);
        });
      });
    }

    _highlightNeighbor(specificVia, dest) {
      this.scrollEl.querySelectorAll('[data-nbr-card]').forEach((card) => {
        const nbr = card.getAttribute('data-nbr-card');
        if (specificVia) {
          card.classList.toggle('is-lit', nbr === specificVia);
          card.classList.toggle('is-dimmed', nbr !== specificVia);
        } else {
          card.classList.remove('is-lit', 'is-dimmed');
        }
      });

      this.scrollEl.querySelectorAll('[data-nbr-cell]').forEach((cell) => {
        const [nbr, cDest] = cell.getAttribute('data-nbr-cell').split('|');
        const lit = specificVia ? nbr === specificVia && cDest === dest : cDest === dest;
        cell.classList.toggle('is-source-lit', lit);
      });
    }

    _emitCanvasVisual(step, activeRouter, activeDest, specificVia) {
      if (!activeRouter) return;
      const activeEdgeMap = {};
      const provenanceNodeMap = {};
      const nodeBadges = {};

      const tbl = step.tables && step.tables[activeRouter];
      if (tbl) {
        for (const id of step.nodeIds) {
          nodeBadges[id] =
            id === activeRouter ? 'Inspecting' : `D=${RouteLab.formatCost(tbl[id]?.cost)}`;
        }
      }

      if (specificVia) {
        const pal = RouteLab.getNodeColor(specificVia, step.nodeIds);
        activeEdgeMap[edgeKey(activeRouter, specificVia)] = pal.color;
        provenanceNodeMap[specificVia] = pal.color;
      } else if (activeDest && step.calculations && step.calculations[activeRouter]) {
        const calc = step.calculations[activeRouter][activeDest];
        if (calc && calc.candidates) {
          for (const cand of calc.candidates) {
            const pal = RouteLab.getNodeColor(cand.via, step.nodeIds);
            if (cand.isWinner) {
              activeEdgeMap[edgeKey(activeRouter, cand.via)] = '#10B981';
              provenanceNodeMap[cand.via] = '#10B981';
            } else {
              provenanceNodeMap[cand.via] = pal.color;
            }
          }
        }
      }

      this.cb.onHoverVisual({
        focusedNodeId: activeRouter,
        activeEdgeMap,
        provenanceNodeMap,
        nodeBadges
      });
    }
  }

  RouteLab.DVInspector = DVInspector;
})(window);
