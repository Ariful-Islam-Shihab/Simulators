# RouteLab — Interactive Distance Vector & Link-State Simulator

A beginner-friendly, light-orange themed visual simulator for learning **Distance Vector (Bellman-Ford)** and **Link-State (Dijkstra)** routing algorithms step by step.

## Features

- **Distance Vector (Bellman-Ford)**
  - Visualizes routers exchanging distance tables with animated packets across links.
  - Color-coded neighbor table cards with live provenance lighting: hover any candidate term in the minimum calculation to simultaneously light up the source cell in the neighbor's table and the corresponding link on the network map.
  - Switch between individual router step-by-step calculations and an **All Routers** overview.
- **Link-State (Dijkstra)**
  - Pure step-by-step Dijkstra walkthrough from any chosen source router.
  - Checks one unvisited neighbor per step with a clear side-by-side comparison (`Current Best` vs `New Path`) and a live **Dijkstra Progress Table**.
  - Highlights the Shortest-Path Tree and generates the final **Routing Table** with hover-to-trace paths.
- **Effortless Topology Editor**
  - Add routers with one click (`+ Add Router`) or double-click on the canvas, drag routers freely, connect links with live guide lines, and click any link cost pill to edit weights inline.
  - Includes a form-based **Edit Network** modal and 4 built-in example networks.

## Run Locally

Zero build step or dependencies required—simply open `index.html` in any modern web browser.
