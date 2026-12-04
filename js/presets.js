/* ==========================================================================
   RouteLab — Curated Network Presets & Provenance Color Helpers
   ========================================================================== */
(function (global) {
  const RouteLab = (global.RouteLab = global.RouteLab || {});

  RouteLab.PROVENANCE_PALETTE = [
    { color: '#E11D48', bg: '#FFF1F2', name: 'Rose' },
    { color: '#0D9488', bg: '#F0FDFA', name: 'Teal' },
    { color: '#4F46E5', bg: '#EEF2FF', name: 'Indigo' },
    { color: '#9333EA', bg: '#FAF5FF', name: 'Purple' },
    { color: '#0284C7', bg: '#F0F9FF', name: 'Sky' },
    { color: '#CA8A04', bg: '#FEFCE8', name: 'Ochre' },
    { color: '#16A34A', bg: '#F0FDF4', name: 'Forest' },
    { color: '#C026D3', bg: '#FDF4FF', name: 'Fuchsia' }
  ];

  RouteLab.getNodeColor = function (nodeId, allNodeIds) {
    const idx = Math.max(0, allNodeIds.indexOf(nodeId));
    return RouteLab.PROVENANCE_PALETTE[idx % RouteLab.PROVENANCE_PALETTE.length];
  };

  RouteLab.formatCost = function (val, infThreshold) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '∞';
    if (infThreshold && val >= infThreshold) return '∞';
    return String(val);
  };

  RouteLab.PRESETS = {
    'kr-dv': {
      name: 'Classic 3-Node (A-B-C)',
      description: 'Classic Kurose-Ross triangle showing multi-round Distance Vector relaxation.',
      nodes: [
        { id: 'A', x: 165, y: 340 },
        { id: 'B', x: 340, y: 120 },
        { id: 'C', x: 515, y: 340 }
      ],
      edges: [
        { id: 'e1', from: 'A', to: 'B', cost: 2, down: false },
        { id: 'e2', from: 'B', to: 'C', cost: 1, down: false },
        { id: 'e3', from: 'A', to: 'C', cost: 7, down: false }
      ]
    },
    'kr-ls': {
      name: 'Textbook 6-Node Mesh',
      description: 'Classic 6-router mesh (A–F) showcasing rich Dijkstra relaxations and multi-hop DV tables.',
      nodes: [
        { id: 'A', x: 105, y: 260 },
        { id: 'B', x: 245, y: 120 },
        { id: 'C', x: 435, y: 120 },
        { id: 'D', x: 245, y: 395 },
        { id: 'E', x: 435, y: 395 },
        { id: 'F', x: 575, y: 260 }
      ],
      edges: [
        { id: 'e1', from: 'A', to: 'B', cost: 2, down: false },
        { id: 'e2', from: 'A', to: 'C', cost: 5, down: false },
        { id: 'e3', from: 'A', to: 'D', cost: 1, down: false },
        { id: 'e4', from: 'B', to: 'C', cost: 3, down: false },
        { id: 'e5', from: 'B', to: 'D', cost: 2, down: false },
        { id: 'e6', from: 'D', to: 'C', cost: 3, down: false },
        { id: 'e7', from: 'D', to: 'E', cost: 1, down: false },
        { id: 'e8', from: 'C', to: 'E', cost: 1, down: false },
        { id: 'e9', from: 'C', to: 'F', cost: 5, down: false },
        { id: 'e10', from: 'E', to: 'F', cost: 2, down: false }
      ]
    },
    diamond: {
      name: '5-Node Diamond Network',
      description: 'Asymmetric 5-router diamond where indirect paths beat expensive direct links.',
      nodes: [
        { id: 'A', x: 110, y: 260 },
        { id: 'B', x: 295, y: 115 },
        { id: 'C', x: 340, y: 260 },
        { id: 'D', x: 295, y: 405 },
        { id: 'E', x: 555, y: 260 }
      ],
      edges: [
        { id: 'e1', from: 'A', to: 'B', cost: 4, down: false },
        { id: 'e2', from: 'A', to: 'D', cost: 1, down: false },
        { id: 'e3', from: 'B', to: 'C', cost: 2, down: false },
        { id: 'e4', from: 'D', to: 'C', cost: 2, down: false },
        { id: 'e5', from: 'B', to: 'E', cost: 8, down: false },
        { id: 'e6', from: 'C', to: 'E', cost: 3, down: false },
        { id: 'e7', from: 'D', to: 'E', cost: 9, down: false }
      ]
    },
    cti: {
      name: 'Count-to-Infinity Lab',
      description: 'Linear + branch topology ideal for testing Poison Reverse and link-cost increases.',
      nodes: [
        { id: 'A', x: 120, y: 260 },
        { id: 'B', x: 295, y: 260 },
        { id: 'C', x: 470, y: 165 },
        { id: 'D', x: 560, y: 355 }
      ],
      edges: [
        { id: 'e1', from: 'A', to: 'B', cost: 4, down: false },
        { id: 'e2', from: 'B', to: 'C', cost: 1, down: false },
        { id: 'e3', from: 'A', to: 'C', cost: 50, down: false },
        { id: 'e4', from: 'C', to: 'D', cost: 2, down: false }
      ]
    }
  };

  RouteLab.cloneTopology = function (topo) {
    return {
      nodes: topo.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y })),
      edges: topo.edges.map((e) => ({
        id: e.id,
        from: e.from,
        to: e.to,
        cost: Number(e.cost),
        down: Boolean(e.down)
      }))
    };
  };
})(window);
