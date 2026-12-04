/* ==========================================================================
   RouteLab — Main Controller
   Wires effortless canvas editing (inline popovers + quick modal editor),
   Distance Vector & Link-State playback, and keyboard shortcuts.
   ========================================================================== */
(function (global) {
  const RouteLab = (global.RouteLab = global.RouteLab || {});

  const state = {
    algo: 'dv',
    topology: RouteLab.cloneTopology(RouteLab.PRESETS['kr-dv']),
    connectMode: false,

    trace: null,
    stepIdx: 0,
    isPlaying: false,
    playTimer: null,
    playIntervalMs: 1500,

    dvFocusRouter: 'A',
    lsSource: 'A',
    visualState: {}
  };

  let canvas = null;
  let dvInspector = null;
  let lsInspector = null;
  let edgeSeq = 200;
  const dom = {};

  function cacheDom() {
    dom.svg = document.getElementById('network-svg');
    dom.stage = document.getElementById('canvas-stage');
    dom.popover = document.getElementById('canvas-popover');
    dom.legend = document.getElementById('canvas-legend');
    dom.guideTopbar = document.getElementById('guide-topbar');
    dom.guideScroll = document.getElementById('guide-scroll');

    dom.tabDv = document.getElementById('tab-dv');
    dom.tabLs = document.getElementById('tab-ls');
    dom.presetSelect = document.getElementById('preset-select');

    dom.btnAddRouter = document.getElementById('btn-add-router');
    dom.btnConnectMode = document.getElementById('btn-connect-mode');
    dom.modeBanner = document.getElementById('canvas-mode-banner');
    dom.modeText = document.getElementById('canvas-mode-text');
    dom.btnCancelMode = document.getElementById('btn-cancel-mode');
    dom.btnAutoLayout = document.getElementById('btn-auto-layout');
    dom.btnClear = document.getElementById('btn-clear-graph');

    dom.btnOpenEditor = document.getElementById('btn-open-editor');
    dom.editorModal = document.getElementById('editor-modal');
    dom.btnCloseEditor = document.getElementById('btn-close-editor');
    dom.editorBody = document.getElementById('editor-modal-body');

    dom.btnReset = document.getElementById('btn-reset');
    dom.btnPrev = document.getElementById('btn-prev');
    dom.btnPlay = document.getElementById('btn-play');
    dom.playLabel = document.getElementById('play-label');
    dom.iconPlay = document.getElementById('icon-play');
    dom.btnNext = document.getElementById('btn-next');
    dom.btnEnd = document.getElementById('btn-end');
    dom.slider = document.getElementById('timeline-slider');
    dom.stepLabel = document.getElementById('timeline-step-label');
    dom.stepCounter = document.getElementById('timeline-counter');
    dom.speedSelect = document.getElementById('speed-select');
  }

  // ---- Smart Router Placement & Topology Mutations ----
  function nextRouterName() {
    const used = new Set(state.topology.nodes.map((n) => n.id));
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      if (!used.has(ch)) return ch;
    }
    let i = 1;
    while (used.has(`R${i}`)) i++;
    return `R${i}`;
  }

  function findOpenSpot() {
    const cx = 340;
    const cy = 248;
    const n = state.topology.nodes.length;
    if (n === 0) return { x: cx, y: cy };
    // Try candidate spots on concentric rings, picking the one farthest from existing nodes
    let best = { x: cx, y: cy, dist: -1 };
    for (let ring = 0; ring < 2; ring++) {
      const rx = ring === 0 ? 185 : 105;
      const ry = ring === 0 ? 145 : 85;
      for (let k = 0; k < 12; k++) {
        const a = -Math.PI / 2 + (2 * Math.PI * k) / 12 + ring * 0.25;
        const x = Math.round(cx + rx * Math.cos(a));
        const y = Math.round(cy + ry * Math.sin(a));
        let minD = Infinity;
        for (const node of state.topology.nodes) {
          const d = Math.hypot(node.x - x, node.y - y);
          if (d < minD) minD = d;
        }
        if (minD > best.dist) best = { x, y, dist: minD };
      }
    }
    return { x: best.x, y: best.y };
  }

  function addNode(x, y) {
    closePopover();
    const pos = x !== undefined && y !== undefined ? { x, y } : findOpenSpot();
    const id = nextRouterName();
    state.topology.nodes.push({ id, x: pos.x, y: pos.y });
    if (!state.dvFocusRouter) state.dvFocusRouter = id;
    if (!state.lsSource) state.lsSource = id;
    recomputeSimulation(false);
    if (dom.editorModal.classList.contains('open')) renderEditorModal();
  }

  function moveNode(id, x, y) {
    const n = state.topology.nodes.find((node) => node.id === id);
    if (!n) return;
    n.x = x;
    n.y = y;
    closePopover();
    canvas.render(state.topology, state.visualState);
  }

  function renameNode(oldId, newIdRaw) {
    const newId = newIdRaw.trim().toUpperCase().slice(0, 4);
    if (!newId || newId === oldId) return;
    if (state.topology.nodes.some((n) => n.id === newId)) return;
    const node = state.topology.nodes.find((n) => n.id === oldId);
    if (!node) return;
    node.id = newId;
    for (const e of state.topology.edges) {
      if (e.from === oldId) e.from = newId;
      if (e.to === oldId) e.to = newId;
    }
    if (state.dvFocusRouter === oldId) state.dvFocusRouter = newId;
    if (state.lsSource === oldId) state.lsSource = newId;
    recomputeSimulation(false);
  }

  function deleteNode(id) {
    closePopover();
    state.topology.nodes = state.topology.nodes.filter((n) => n.id !== id);
    state.topology.edges = state.topology.edges.filter((e) => e.from !== id && e.to !== id);
    recomputeSimulation(false);
    if (dom.editorModal.classList.contains('open')) renderEditorModal();
  }

  function createEdge(from, to, cost, popoverPos) {
    if (from === to) return;
    const existing = state.topology.edges.find(
      (e) => (e.from === from && e.to === to) || (e.from === to && e.to === from)
    );
    if (existing) {
      if (popoverPos) openEdgePopover(existing.id, popoverPos);
      return;
    }
    const id = `e${++edgeSeq}`;
    state.topology.edges.push({
      id,
      from,
      to,
      cost: Math.max(1, Math.min(999, Math.round(Number(cost) || 2))),
      down: false
    });
    setConnectMode(false);
    recomputeSimulation(false);
    if (popoverPos) openEdgePopover(id, popoverPos);
    if (dom.editorModal.classList.contains('open')) renderEditorModal();
  }

  function updateEdgeCost(edgeId, newCost) {
    const edge = state.topology.edges.find((e) => e.id === edgeId);
    if (!edge) return;
    edge.cost = Math.max(1, Math.min(999, Math.round(Number(newCost) || 1)));
    recomputeSimulation(true);
    if (dom.editorModal.classList.contains('open')) renderEditorModal();
  }

  function deleteEdge(edgeId) {
    closePopover();
    state.topology.edges = state.topology.edges.filter((e) => e.id !== edgeId);
    recomputeSimulation(false);
    if (dom.editorModal.classList.contains('open')) renderEditorModal();
  }

  function autoLayout() {
    closePopover();
    const nodes = state.topology.nodes;
    const n = nodes.length;
    if (n === 0) return;
    const cx = 340;
    const cy = 248;
    const rx = n <= 3 ? 170 : 210;
    const ry = n <= 3 ? 130 : 155;
    nodes.forEach((node, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      node.x = Math.round(cx + rx * Math.cos(a));
      node.y = Math.round(cy + ry * Math.sin(a));
    });
    canvas.render(state.topology, state.visualState);
  }

  // ---- Connect Mode ----
  function setConnectMode(enabled, initialSourceId) {
    state.connectMode = Boolean(enabled);
    closePopover();
    canvas.setConnectMode(state.connectMode, initialSourceId);
    dom.btnConnectMode.classList.toggle('btn-active', state.connectMode);
    dom.modeBanner.classList.toggle('visible', state.connectMode);
    dom.modeText.textContent = initialSourceId
      ? `Connect from Router ${initialSourceId}: Now click the second router to connect.`
      : 'Connect Mode: Click the first router, then click the second router.';
  }

  // ---- Inline Floating Popovers Right on the Canvas ----
  function closePopover() {
    dom.popover.classList.remove('open');
    dom.popover.innerHTML = '';
  }

  function positionPopover(anchorPos) {
    const pad = 10;
    const stageW = dom.stage.clientWidth;
    const stageH = dom.stage.clientHeight;
    const popW = dom.popover.offsetWidth || 220;
    const popH = dom.popover.offsetHeight || 130;

    // Prefer placing above the anchor; flip below if there isn't enough room at the top
    let top = anchorPos.y - popH - 18;
    if (top < pad) {
      top = anchorPos.y + 22;
    }
    top = Math.max(pad, Math.min(stageH - popH - pad, top));

    let left = anchorPos.x - popW / 2;
    left = Math.max(pad, Math.min(stageW - popW - pad, left));

    dom.popover.style.left = `${Math.round(left)}px`;
    dom.popover.style.top = `${Math.round(top)}px`;
  }

  function openEdgePopover(edgeId, pos) {
    const edge = state.topology.edges.find((e) => e.id === edgeId);
    if (!edge) return;
    dom.popover.innerHTML = `
      <div class="popover-head">
        <span>Link ${edge.from} – ${edge.to} Cost</span>
        <button id="pop-close" class="btn btn-icon" style="min-width:24px; min-height:24px; padding:2px;">✕</button>
      </div>
      <div class="stepper-row">
        <button id="pop-dec" class="stepper-btn" title="Decrease weight">−</button>
        <input id="pop-cost" class="input-field" type="number" min="1" max="999" value="${edge.cost}" style="width:76px; text-align:center;" />
        <button id="pop-inc" class="stepper-btn" title="Increase weight">+</button>
      </div>
      <button id="pop-del" class="btn btn-danger" style="padding:5px 10px; font-size:12px;">Delete Link</button>
    `;
    dom.popover.classList.add('open');
    positionPopover(pos);

    const input = dom.popover.querySelector('#pop-cost');
    input.focus();
    input.select();

    const apply = (val) => {
      const clamped = Math.max(1, Math.min(999, Math.round(Number(val) || 1)));
      input.value = String(clamped);
      updateEdgeCost(edge.id, clamped);
    };

    dom.popover.querySelector('#pop-dec').addEventListener('click', () => apply(Number(input.value) - 1));
    dom.popover.querySelector('#pop-inc').addEventListener('click', () => apply(Number(input.value) + 1));
    input.addEventListener('change', () => apply(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        apply(input.value);
        closePopover();
      } else if (e.key === 'Escape') {
        closePopover();
      }
    });
    dom.popover.querySelector('#pop-del').addEventListener('click', () => deleteEdge(edge.id));
    dom.popover.querySelector('#pop-close').addEventListener('click', closePopover);
  }

  function openNodePopover(nodeId, pos) {
    const node = state.topology.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    dom.popover.innerHTML = `
      <div class="popover-head">
        <span>Router ${node.id}</span>
        <button id="pop-close" class="btn btn-icon" style="min-width:24px; min-height:24px; padding:2px;">✕</button>
      </div>
      <div class="stepper-row">
        <span style="font-size:12px; color:var(--ink-secondary); font-weight:600;">Name:</span>
        <input id="pop-name" class="input-field" type="text" maxlength="4" value="${node.id}" style="width:74px; text-align:center;" />
      </div>
      <div style="display:flex; gap:6px;">
        <button id="pop-link" class="btn btn-soft" style="flex:1; padding:5px 8px; font-size:12px;">+ Link</button>
        <button id="pop-del" class="btn btn-danger" style="padding:5px 8px; font-size:12px;">Delete</button>
      </div>
    `;
    dom.popover.classList.add('open');
    positionPopover(pos);

    const nameInput = dom.popover.querySelector('#pop-name');
    nameInput.addEventListener('change', () => {
      renameNode(node.id, nameInput.value);
      closePopover();
    });
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        renameNode(node.id, nameInput.value);
        closePopover();
      } else if (e.key === 'Escape') {
        closePopover();
      }
    });
    dom.popover.querySelector('#pop-link').addEventListener('click', () => setConnectMode(true, node.id));
    dom.popover.querySelector('#pop-del').addEventListener('click', () => deleteNode(node.id));
    dom.popover.querySelector('#pop-close').addEventListener('click', closePopover);
  }

  // ---- Easy Form Modal to Edit Network Topology ----
  function renderEditorModal() {
    const nodes = state.topology.nodes;
    const edges = state.topology.edges;
    const optsHtml = nodes.map((n) => `<option value="${n.id}">${n.id}</option>`).join('');

    dom.editorBody.innerHTML = `
      <div>
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
          <strong style="font-family:var(--font-display); font-size:14px;">Routers (${nodes.length})</strong>
          <button id="ed-add-router" class="btn btn-primary" style="padding:5px 11px; font-size:12px;">+ Add Router</button>
        </div>
        <div class="pill-row">
          ${
            nodes.length === 0
              ? `<span style="font-size:12.5px; color:var(--ink-muted);">No routers yet. Click "+ Add Router".</span>`
              : nodes
                  .map(
                    (n) => `
                <span class="pill-btn" style="cursor:default;">
                  ${n.id}
                  <button data-ed-del-node="${n.id}" style="border:none; background:transparent; color:var(--danger-ink); font-weight:800; cursor:pointer; padding:0 2px;" title="Remove router ${n.id}">×</button>
                </span>`
                  )
                  .join('')
          }
        </div>
      </div>

      <div style="border-top:1px solid var(--border-hairline); padding-top:14px;">
        <strong style="display:block; font-family:var(--font-display); font-size:14px; margin-bottom:8px;">Add a Link</strong>
        ${
          nodes.length < 2
            ? `<span style="font-size:12.5px; color:var(--ink-muted);">Add at least 2 routers to create a link.</span>`
            : `<div class="editor-form-row">
                <select id="ed-from" class="select-pill">${optsHtml}</select>
                <span style="font-weight:700; color:var(--ink-muted);">to</span>
                <select id="ed-to" class="select-pill">${optsHtml}</select>
                <span style="font-weight:700; color:var(--ink-muted);">Cost:</span>
                <input id="ed-cost" class="input-field" type="number" min="1" max="999" value="2" style="width:72px; text-align:center;" />
                <button id="ed-add-link" class="btn btn-primary">+ Add Link</button>
              </div>`
        }
      </div>

      <div style="border-top:1px solid var(--border-hairline); padding-top:14px;">
        <strong style="display:block; font-family:var(--font-display); font-size:14px; margin-bottom:8px;">Existing Links (${edges.length})</strong>
        <div class="editor-link-list">
          ${
            edges.length === 0
              ? `<div class="empty-hint">No links yet.</div>`
              : edges
                  .map(
                    (e) => `
                <div class="editor-link-item">
                  <strong style="font-family:var(--font-mono); font-size:13px;">${e.from}  ↔  ${e.to}</strong>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <label style="font-size:12px; color:var(--ink-secondary); display:inline-flex; align-items:center; gap:5px;">
                      Cost
                      <input data-ed-cost="${e.id}" class="input-field" type="number" min="1" max="999" value="${e.cost}" style="width:68px; text-align:center; padding:4px 6px;" />
                    </label>
                    <button data-ed-del-edge="${e.id}" class="btn btn-danger" style="padding:4px 9px; font-size:12px;">Remove</button>
                  </div>
                </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    dom.editorBody.querySelector('#ed-add-router').addEventListener('click', () => addNode());

    dom.editorBody.querySelectorAll('[data-ed-del-node]').forEach((btn) => {
      btn.addEventListener('click', () => deleteNode(btn.getAttribute('data-ed-del-node')));
    });

    const addLinkBtn = dom.editorBody.querySelector('#ed-add-link');
    if (addLinkBtn) {
      const toSel = dom.editorBody.querySelector('#ed-to');
      if (nodes.length >= 2) toSel.value = nodes[1].id;
      addLinkBtn.addEventListener('click', () => {
        const from = dom.editorBody.querySelector('#ed-from').value;
        const to = toSel.value;
        const cost = dom.editorBody.querySelector('#ed-cost').value;
        if (from !== to) createEdge(from, to, cost, null);
      });
    }

    dom.editorBody.querySelectorAll('[data-ed-cost]').forEach((inp) => {
      inp.addEventListener('change', () => updateEdgeCost(inp.getAttribute('data-ed-cost'), inp.value));
    });

    dom.editorBody.querySelectorAll('[data-ed-del-edge]').forEach((btn) => {
      btn.addEventListener('click', () => deleteEdge(btn.getAttribute('data-ed-del-edge')));
    });
  }

  // ---- Simulation Lifecycle ----
  function recomputeSimulation(preserveStepIdx) {
    stopPlayback();
    const nodeIds = state.topology.nodes.map((n) => n.id).sort((a, b) => a.localeCompare(b));
    if (!nodeIds.includes(state.dvFocusRouter)) state.dvFocusRouter = nodeIds[0] || null;
    if (!nodeIds.includes(state.lsSource)) state.lsSource = nodeIds[0] || null;

    if (state.algo === 'dv') {
      state.trace = RouteLab.runDistanceVector(state.topology, {
        poisonReverse: false,
        infinityCap: null,
        microStep: false
      });
    } else {
      state.trace = RouteLab.runLinkState(state.topology, state.lsSource);
    }

    const maxIdx = Math.max(0, state.trace.steps.length - 1);
    state.stepIdx = preserveStepIdx ? Math.min(state.stepIdx, maxIdx) : 0;
    renderAll(false);
  }

  function getCurrentStep() {
    if (!state.trace || !state.trace.steps.length) return null;
    return state.trace.steps[state.stepIdx] || state.trace.steps[0];
  }

  function goToStep(idx, animatePackets) {
    if (!state.trace) return;
    const maxIdx = state.trace.steps.length - 1;
    state.stepIdx = Math.max(0, Math.min(maxIdx, idx));
    dom.guideScroll.scrollTop = 0;
    renderAll(Boolean(animatePackets));
  }

  function togglePlayback() {
    if (state.isPlaying) {
      stopPlayback();
      return;
    }
    if (!state.trace) return;
    if (state.stepIdx >= state.trace.steps.length - 1) {
      state.stepIdx = 0;
      renderAll(true);
    }
    state.isPlaying = true;
    updatePlayButton();
    state.playTimer = setInterval(() => {
      if (state.stepIdx < state.trace.steps.length - 1) {
        goToStep(state.stepIdx + 1, true);
      } else {
        stopPlayback();
      }
    }, state.playIntervalMs);
  }

  function stopPlayback() {
    state.isPlaying = false;
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
    updatePlayButton();
  }

  function updatePlayButton() {
    dom.playLabel.textContent = state.isPlaying ? 'Pause' : 'Auto Play';
    dom.iconPlay.innerHTML = state.isPlaying
      ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
      : '<polygon points="6 4 20 12 6 20 6 4"/>';
  }

  function renderAll(triggerPackets) {
    const step = getCurrentStep();
    if (!step) return;

    if (state.algo === 'dv') {
      dvInspector.render(step, state);
    } else {
      lsInspector.render(step);
    }

    renderLegend();
    renderTimeline(step);

    if (triggerPackets && step.packets && step.packets.length > 0) {
      const styled = step.packets.map((p) => {
        const pal = RouteLab.getNodeColor(p.from, step.nodeIds);
        return { ...p, color: pal.color };
      });
      canvas.animatePackets(styled);
    }
  }

  function renderLegend() {
    if (state.algo === 'dv') {
      dom.legend.innerHTML = `
        <span class="legend-item"><span class="legend-dot" style="background:#EA580C;"></span>Inspecting</span>
        <span class="legend-item"><span class="legend-dot" style="background:#10B981;"></span>Smallest Route</span>
      `;
    } else {
      dom.legend.innerHTML = `
        <span class="legend-item"><span class="legend-dot" style="background:#EA580C;"></span>Visited</span>
        <span class="legend-item"><span class="legend-dot" style="background:#10B981;"></span>Active Router</span>
        <span class="legend-item"><span class="legend-dot" style="background:#F59E0B;"></span>Unvisited Frontier</span>
      `;
    }
  }

  function renderTimeline(step) {
    const total = state.trace.steps.length;
    dom.slider.max = String(Math.max(0, total - 1));
    dom.slider.value = String(state.stepIdx);
    dom.stepCounter.textContent = `Step ${state.stepIdx + 1} / ${total}`;
    dom.stepLabel.textContent = `${step.phaseLabel || ''} — ${step.title || ''}`;

    dom.btnReset.disabled = state.stepIdx <= 0;
    dom.btnPrev.disabled = state.stepIdx <= 0;
    dom.btnNext.disabled = state.stepIdx >= total - 1;
    dom.btnEnd.disabled = state.stepIdx >= total - 1;
  }

  // ---- Event Wiring ----
  function bindUi() {
    [dom.tabDv, dom.tabLs].forEach((tab) => {
      tab.addEventListener('click', () => {
        const algo = tab.getAttribute('data-algo');
        if (algo === state.algo) return;
        state.algo = algo;
        closePopover();
        dom.tabDv.classList.toggle('active', algo === 'dv');
        dom.tabLs.classList.toggle('active', algo === 'ls');
        dom.tabDv.setAttribute('aria-selected', String(algo === 'dv'));
        dom.tabLs.setAttribute('aria-selected', String(algo === 'ls'));
        recomputeSimulation(false);
      });
    });

    dom.presetSelect.addEventListener('change', () => {
      const preset = RouteLab.PRESETS[dom.presetSelect.value];
      if (!preset) return;
      closePopover();
      setConnectMode(false);
      state.topology = RouteLab.cloneTopology(preset);
      recomputeSimulation(false);
    });

    dom.btnAddRouter.addEventListener('click', () => addNode());
    dom.btnConnectMode.addEventListener('click', () => setConnectMode(!state.connectMode));
    dom.btnCancelMode.addEventListener('click', () => setConnectMode(false));
    dom.btnAutoLayout.addEventListener('click', autoLayout);
    dom.btnClear.addEventListener('click', () => {
      closePopover();
      setConnectMode(false);
      state.topology = { nodes: [], edges: [] };
      recomputeSimulation(false);
    });

    dom.btnOpenEditor.addEventListener('click', () => {
      closePopover();
      setConnectMode(false);
      renderEditorModal();
      dom.editorModal.classList.add('open');
    });
    dom.btnCloseEditor.addEventListener('click', () => dom.editorModal.classList.remove('open'));
    dom.editorModal.addEventListener('click', (e) => {
      if (e.target === dom.editorModal) dom.editorModal.classList.remove('open');
    });

    dom.btnReset.addEventListener('click', () => { stopPlayback(); goToStep(0, false); });
    dom.btnPrev.addEventListener('click', () => { stopPlayback(); goToStep(state.stepIdx - 1, false); });
    dom.btnPlay.addEventListener('click', togglePlayback);
    dom.btnNext.addEventListener('click', () => { stopPlayback(); goToStep(state.stepIdx + 1, true); });
    dom.btnEnd.addEventListener('click', () => { stopPlayback(); goToStep(state.trace.steps.length - 1, false); });
    dom.slider.addEventListener('input', () => { stopPlayback(); goToStep(Number(dom.slider.value), true); });
    dom.speedSelect.addEventListener('change', () => {
      state.playIntervalMs = Number(dom.speedSelect.value);
      if (state.isPlaying) { stopPlayback(); togglePlayback(); }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closePopover();
        setConnectMode(false);
        dom.editorModal.classList.remove('open');
        return;
      }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stopPlayback(); goToStep(state.stepIdx + 1, true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlayback(); goToStep(state.stepIdx - 1, false); }
      else if (e.key === ' ') { e.preventDefault(); togglePlayback(); }
      else if (e.key === 'Home') { stopPlayback(); goToStep(0, false); }
      else if (e.key === 'End') { stopPlayback(); goToStep(state.trace.steps.length - 1, false); }
    });
  }

  function init() {
    cacheDom();

    canvas = new RouteLab.GraphCanvas(dom.svg, dom.stage, {
      onAddNodeAt: (x, y) => addNode(x, y),
      onMoveNode: moveNode,
      onClickEdge: (edgeId, pos) => openEdgePopover(edgeId, pos),
      onClickNode: (nodeId, pos) => {
        if (state.algo === 'dv') {
          state.dvFocusRouter = nodeId;
          renderAll(false);
        } else {
          state.lsSource = nodeId;
          recomputeSimulation(false);
        }
        openNodePopover(nodeId, pos);
      },
      onConnectStep: (srcId) => {
        dom.modeText.textContent = srcId
          ? `Connect from Router ${srcId}: Now click the second router to connect.`
          : 'Connect Mode: Click the first router, then click the second router.';
      },
      onCreateEdge: (from, to, midPos) => createEdge(from, to, 2, midPos),
      onClosePopover: closePopover
    });

    dvInspector = new RouteLab.DVInspector(dom.guideTopbar, dom.guideScroll, {
      onSelectRouter: (routerId) => {
        state.dvFocusRouter = routerId;
        renderAll(false);
      },
      onHoverVisual: (vs) => {
        state.visualState = vs;
        canvas.render(state.topology, state.visualState);
      }
    });

    lsInspector = new RouteLab.LSInspector(dom.guideTopbar, dom.guideScroll, {
      onSelectSource: (srcId) => {
        state.lsSource = srcId;
        recomputeSimulation(false);
      },
      onHoverVisual: (vs) => {
        state.visualState = vs;
        canvas.render(state.topology, state.visualState);
      }
    });

    bindUi();
    recomputeSimulation(false);
  }

  window.addEventListener('DOMContentLoaded', init);
})(window);
