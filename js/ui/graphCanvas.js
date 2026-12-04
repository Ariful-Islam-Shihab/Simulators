/* ==========================================================================
   RouteLab — Effortless Interactive SVG Network Canvas
   - Drag any router smoothly (no mode switching!)
   - Click any link weight to open inline stepper right on the link
   - Double-click empty canvas to add a router
   - Connect Mode shows live rubber-band line and pops weight editor immediately
   ========================================================================== */
(function (global) {
  const RouteLab = (global.RouteLab = global.RouteLab || {});
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvg(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
    }
    return el;
  }

  class GraphCanvas {
    constructor(svgEl, stageEl, callbacks) {
      this.svg = svgEl;
      this.stage = stageEl;
      this.layerEdges = svgEl.querySelector('#layer-edges');
      this.layerDraft = svgEl.querySelector('#layer-draft');
      this.layerPackets = svgEl.querySelector('#layer-packets');
      this.layerNodes = svgEl.querySelector('#layer-nodes');
      this.cb = callbacks;

      this.connectMode = false;
      this.edgeSourceId = null;
      this.topology = { nodes: [], edges: [] };
      this.visualState = {};

      this.draggingNodeId = null;
      this.dragMoved = false;
      this.pointerSvgPos = { x: 340, y: 250 };
      this.packetRafId = null;

      this._bindEvents();
    }

    setConnectMode(enabled, initialSourceId) {
      this.connectMode = Boolean(enabled);
      this.edgeSourceId = enabled && initialSourceId ? initialSourceId : null;
      this.svg.style.cursor = this.connectMode ? 'crosshair' : 'default';
      if (this.edgeSourceId) {
        const src = this.topology.nodes.find((n) => n.id === this.edgeSourceId);
        if (src) this.pointerSvgPos = { x: src.x, y: src.y };
      }
      this._renderNodes();
      this._renderDraftEdge();
    }

    getSvgPoint(clientX, clientY) {
      const pt = this.svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const ctm = this.svg.getScreenCTM();
      if (!ctm) return { x: 340, y: 250 };
      const res = pt.matrixTransform(ctm.inverse());
      return {
        x: Math.max(40, Math.min(640, Math.round(res.x))),
        y: Math.max(48, Math.min(448, Math.round(res.y)))
      };
    }

    /** Convert SVG coordinates (viewBox) into CSS pixel position relative to stageEl */
    svgToStagePos(svgX, svgY) {
      const pt = this.svg.createSVGPoint();
      pt.x = svgX;
      pt.y = svgY;
      const ctm = this.svg.getScreenCTM();
      const stageRect = this.stage.getBoundingClientRect();
      if (!ctm) return { x: stageRect.width / 2, y: stageRect.height / 2 };
      const screenPt = pt.matrixTransform(ctm);
      return {
        x: screenPt.x - stageRect.left,
        y: screenPt.y - stageRect.top
      };
    }

    _bindEvents() {
      this.svg.addEventListener('pointerdown', (e) => {
        if (e.target === this.svg) {
          this.cb.onClosePopover();
        }
      });

      this.svg.addEventListener('dblclick', (e) => {
        if (e.target === this.svg && !this.connectMode) {
          const pos = this.getSvgPoint(e.clientX, e.clientY);
          this.cb.onAddNodeAt(pos.x, pos.y);
        }
      });

      window.addEventListener('pointermove', (e) => {
        if (this.draggingNodeId) {
          const pos = this.getSvgPoint(e.clientX, e.clientY);
          this.dragMoved = true;
          this.cb.onMoveNode(this.draggingNodeId, pos.x, pos.y);
        } else if (this.connectMode && this.edgeSourceId) {
          this.pointerSvgPos = this.getSvgPoint(e.clientX, e.clientY);
          this._renderDraftEdge();
        }
      });

      window.addEventListener('pointerup', () => {
        this.draggingNodeId = null;
      });
    }

    render(topology, visualState) {
      this.topology = topology;
      this.visualState = visualState || {};
      this._renderEdges();
      this._renderNodes();
      this._renderDraftEdge();
    }

    _edgeKey(a, b) {
      return a < b ? `${a}--${b}` : `${b}--${a}`;
    }

    _renderEdges() {
      this.layerEdges.innerHTML = '';
      const nodeMap = new Map(this.topology.nodes.map((n) => [n.id, n]));
      const vs = this.visualState;
      const sptSet = new Set(vs.sptEdgeKeys || []);
      const activeEdges = vs.activeEdgeMap || {};
      const pulseEdgeKey = vs.pulseEdgeKey || null;

      for (const edge of this.topology.edges) {
        const n1 = nodeMap.get(edge.from);
        const n2 = nodeMap.get(edge.to);
        if (!n1 || !n2) continue;

        const key = this._edgeKey(edge.from, edge.to);
        const activeColor = activeEdges[key];
        const isSpt = sptSet.has(key);
        const isPulse = pulseEdgeKey === key;

        const g = createSvg('g', { 'data-edge-id': edge.id });

        const hit = createSvg('line', {
          x1: n1.x,
          y1: n1.y,
          x2: n2.x,
          y2: n2.y,
          class: 'graph-edge-hit'
        });

        const lineClasses = ['graph-edge-line'];
        if (isSpt) lineClasses.push('is-spt');
        if (activeColor) lineClasses.push('is-active');
        if (isPulse) lineClasses.push('is-pulse');

        const line = createSvg('line', {
          x1: n1.x,
          y1: n1.y,
          x2: n2.x,
          y2: n2.y,
          class: lineClasses.join(' ')
        });
        if (activeColor) {
          line.style.setProperty('--edge-color', activeColor);
        }

        const mx = (n1.x + n2.x) / 2;
        const my = (n1.y + n2.y) / 2;
        const pillGroup = createSvg('g', {
          class: 'edge-pill' + (activeColor || isPulse ? ' is-active' : '')
        });

        const costStr = String(edge.cost);
        const w = Math.max(32, costStr.length * 9 + 16);
        const rect = createSvg('rect', {
          x: mx - w / 2,
          y: my - 13,
          width: w,
          height: 26,
          rx: 9,
          class: 'edge-pill-rect'
        });
        if (activeColor) rect.setAttribute('stroke', activeColor);

        const text = createSvg('text', {
          x: mx,
          y: my,
          class: 'edge-pill-text'
        });
        text.textContent = costStr;

        pillGroup.appendChild(rect);
        pillGroup.appendChild(text);

        const openWeightEditor = (ev) => {
          ev.stopPropagation();
          if (this.connectMode) return;
          const pos = this.svgToStagePos(mx, my);
          this.cb.onClickEdge(edge.id, pos);
        };

        hit.addEventListener('click', openWeightEditor);
        pillGroup.addEventListener('click', openWeightEditor);

        g.appendChild(hit);
        g.appendChild(line);
        g.appendChild(pillGroup);
        this.layerEdges.appendChild(g);
      }
    }

    _renderNodes() {
      this.layerNodes.innerHTML = '';
      const vs = this.visualState;
      const settledSet = new Set(vs.settledNodes || []);
      const frontierSet = new Set(vs.frontierNodes || []);
      const provNodeMap = vs.provenanceNodeMap || {};
      const distBadges = vs.nodeBadges || {};

      for (const node of this.topology.nodes) {
        const isFocused = vs.focusedNodeId === node.id;
        const isSource = vs.sourceNodeId === node.id;
        const isSettled = settledSet.has(node.id);
        const isFrontier = frontierSet.has(node.id);
        const isCurrentW = vs.currentW === node.id;
        const provColor = provNodeMap[node.id];

        const classes = ['graph-node'];
        if (isFocused) classes.push('is-focused');
        if (isSource) classes.push('is-source');
        else if (isCurrentW) classes.push('is-current-w');
        else if (isSettled) classes.push('is-settled');
        else if (isFrontier) classes.push('is-frontier');
        if (provColor) classes.push('is-prov');

        const g = createSvg('g', {
          transform: `translate(${node.x}, ${node.y})`,
          class: classes.join(' '),
          'data-node-id': node.id
        });
        if (provColor) g.style.setProperty('--node-color', provColor);

        const halo = createSvg('circle', { cx: 0, cy: 0, r: 31, class: 'node-halo' });
        const body = createSvg('circle', { cx: 0, cy: 0, r: 23, class: 'node-body' });

        if (this.connectMode && this.edgeSourceId === node.id) {
          body.setAttribute('stroke', '#EA580C');
          body.setAttribute('stroke-width', '4');
          body.setAttribute('stroke-dasharray', '5 3');
        }

        const label = createSvg('text', { x: 0, y: 0, class: 'node-label' });
        label.textContent = node.id;

        g.appendChild(halo);
        g.appendChild(body);
        g.appendChild(label);

        if (distBadges[node.id]) {
          const badgeText = distBadges[node.id];
          const bw = Math.max(42, badgeText.length * 7.4 + 12);
          const bg = createSvg('rect', {
            x: -bw / 2,
            y: 26,
            width: bw,
            height: 19,
            rx: 9,
            fill: isCurrentW ? '#ECFDF5' : '#FFF7ED',
            stroke: isCurrentW ? '#10B981' : '#FDBA74',
            'stroke-width': 1.3
          });
          const bt = createSvg('text', { x: 0, y: 39, class: 'node-dist-pill' });
          bt.textContent = badgeText;
          g.appendChild(bg);
          g.appendChild(bt);
        }

        g.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          if (this.connectMode) {
            if (!this.edgeSourceId) {
              this.edgeSourceId = node.id;
              this.pointerSvgPos = { x: node.x, y: node.y };
              this._renderNodes();
              this._renderDraftEdge();
              this.cb.onConnectStep(node.id);
            } else if (this.edgeSourceId !== node.id) {
              const from = this.edgeSourceId;
              const to = node.id;
              this.edgeSourceId = null;
              this._renderDraftEdge();
              const n1 = this.topology.nodes.find((x) => x.id === from);
              const n2 = this.topology.nodes.find((x) => x.id === to);
              const midPos = n1 && n2 ? this.svgToStagePos((n1.x + n2.x) / 2, (n1.y + n2.y) / 2) : null;
              this.cb.onCreateEdge(from, to, midPos);
            } else {
              this.edgeSourceId = null;
              this._renderNodes();
              this._renderDraftEdge();
              this.cb.onConnectStep(null);
            }
            return;
          }

          this.draggingNodeId = node.id;
          this.dragMoved = false;
        });

        g.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (!this.connectMode && !this.dragMoved) {
            const pos = this.svgToStagePos(node.x, node.y - 12);
            this.cb.onClickNode(node.id, pos);
          }
        });

        this.layerNodes.appendChild(g);
      }
    }

    _renderDraftEdge() {
      this.layerDraft.innerHTML = '';
      if (!this.connectMode || !this.edgeSourceId) return;
      const src = this.topology.nodes.find((n) => n.id === this.edgeSourceId);
      if (!src) return;
      const line = createSvg('line', {
        x1: src.x,
        y1: src.y,
        x2: this.pointerSvgPos.x,
        y2: this.pointerSvgPos.y,
        stroke: '#EA580C',
        'stroke-width': 3.2,
        'stroke-dasharray': '7 5',
        'stroke-linecap': 'round'
      });
      this.layerDraft.appendChild(line);
    }

    animatePackets(packets) {
      if (this.packetRafId) {
        cancelAnimationFrame(this.packetRafId);
        this.packetRafId = null;
      }
      this.layerPackets.innerHTML = '';
      if (!packets || packets.length === 0) return;

      const nodeMap = new Map(this.topology.nodes.map((n) => [n.id, n]));
      const items = [];
      for (const pkt of packets) {
        const a = nodeMap.get(pkt.from);
        const b = nodeMap.get(pkt.to);
        if (!a || !b) continue;
        const g = createSvg('g', { class: 'packet-orb' });
        const circle = createSvg('circle', {
          cx: a.x,
          cy: a.y,
          r: 9,
          fill: pkt.color || '#EA580C',
          stroke: '#FFFFFF',
          'stroke-width': 2.2
        });
        const txt = createSvg('text', {
          x: a.x,
          y: a.y + 0.5,
          fill: '#FFFFFF',
          'font-family': 'JetBrains Mono, monospace',
          'font-size': 9,
          'font-weight': 800,
          'text-anchor': 'middle',
          'dominant-baseline': 'central'
        });
        txt.textContent = pkt.label || pkt.from;
        g.appendChild(circle);
        g.appendChild(txt);
        this.layerPackets.appendChild(g);
        items.push({ circle, txt, ax: a.x, ay: a.y, bx: b.x, by: b.y });
      }

      const start = performance.now();
      const duration = 740;
      const tick = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        for (const it of items) {
          const x = it.ax + (it.bx - it.ax) * ease;
          const y = it.ay + (it.by - it.ay) * ease;
          it.circle.setAttribute('cx', x);
          it.circle.setAttribute('cy', y);
          it.txt.setAttribute('x', x);
          it.txt.setAttribute('y', y + 0.5);
        }
        if (t < 1) {
          this.packetRafId = requestAnimationFrame(tick);
        } else {
          setTimeout(() => {
            if (this.layerPackets) this.layerPackets.innerHTML = '';
          }, 220);
        }
      };
      this.packetRafId = requestAnimationFrame(tick);
    }
  }

  RouteLab.GraphCanvas = GraphCanvas;
})(window);
