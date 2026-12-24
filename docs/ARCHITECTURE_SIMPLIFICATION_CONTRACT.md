# MICROVERSE MK2 — Architecture Simplification Contract

## Purpose

Keep the civilization deep while keeping the engine understandable, testable, and affordable on mobile hardware. This is a consolidation contract, not a gameplay reduction or a rewrite mandate.

## Existing foundations to reuse

The current codebase already contains the main architectural building blocks. New work should extend these rather than create competing versions:

| Concern | Canonical owner | Rule |
|---|---|---|
| World time and fixed-step execution | `SimulationEngine` in `engine.ts` | Do not add independent clocks to domain systems. |
| Agent decisions and behavior | `ai.ts` with persistent plans in `inhabitants.ts` | Domain systems provide facts/capabilities; one agent plan selects the next action. |
| Routine/reactive work scheduling | `EventDrivenScheduler` in `scheduler.ts` | Prefer scheduled wakeups and meaningful events over repeated full decision scans. |
| Nearby/regional/distant fidelity | `simulationTiers.ts` and `distantCausalSim.ts` | Preserve causal outcomes and elapsed time across tiers. |
| Adaptive device budgets | `AdaptivePerformanceManager` in `performanceManager.ts` | Reduce visual cost first; keep visual and simulation quality independent. |
| Item quantities, condition, mass and transfer | `inventory.ts` | This is the canonical inventory primitive and conservation boundary. |
| Physical containers, storage policy and reward escrow | `storageLogistics.ts` | Containers wrap canonical inventories; never maintain a second item ledger. |
| Voxel terrain and dynamic objects | `world.ts` | World state owns spatial truth; renderers are projections of it. |
| Persistence and schema migration | `persistence.ts` | New persistent state must be versioned and legacy-safe. |
| Structural components and joints | `modularConstruction.ts` | Construction, connection and integrity rules belong together. |

## Seven simplification rules

1. **Reuse before adding.** Search the canonical owner before introducing another manager, queue, clock, cache, or data model.
2. **One source of truth.** Derived UI/render values must be computed from authoritative simulation state, not stored as competing state.
3. **One inventory ledger.** Individuals, stockpiles, containers, and escrow may have different ownership and policies, but quantities move through the same inventory operations.
4. **One world clock.** Domain systems receive elapsed simulation time from the engine; they do not invent their own world-time progression.
5. **One action pipeline.** AI domains expose options and constraints; the inhabitant's persistent plan and coordinator choose the next action. Avoid multiple systems issuing contradictory orders to the same agent.
6. **Events for change, schedules for routine.** Use events for urgent invalidation and scheduled wakeups for routine work. Avoid polling expensive systems every frame when nothing changed.
7. **Measure before optimizing.** Record real subsystem timings and frame percentiles. Do not claim a speedup based only on a theoretical cost model.

## Runtime tiers

Keep the established three-tier model:

- **Nearby:** detailed movement, interaction, animation and local physics.
- **Regional:** batched updates with scaled elapsed time.
- **Distant:** causal/event-driven updates; people, food, construction, births and knowledge must not silently freeze.

Tier changes must not duplicate or discard resources, age, elapsed time, or completed events. Observed/selected entities may be pinned to nearby fidelity.

## Safe consolidation sequence

1. Add regression checks for inventory conservation, deterministic scheduler ordering, and tier time accounting.
2. Route new resource movement through `inventory.ts`; avoid migrating all existing call sites in one risky sweep.
3. Route new routine work through `scheduler.ts`; retain urgent event wakeups.
4. Keep the engine as the only owner of world-clock advancement and fixed-step orchestration.
5. Profile before changing tier budgets, renderer limits, physics frequency, or population caps.
6. Consolidate duplicate logic incrementally behind tests; preserve save compatibility and legacy world formats.

## Explicit non-goals

- Do not remove features, materials, inventions, animals, cultures, or player abilities to make the code smaller.
- Do not reduce simulated population quality as a substitute for performance work.
- Do not rewrite all systems into one giant file or one giant manager.
- Do not merge unrelated domain systems merely because they share a word such as resource, event, or task.
- Do not change save schema or serialized field meaning without a migration and regression coverage.

## Verification

Run `npm run test:architecture`, the existing domain regression scripts, `npm run lint`, and `npm run build`. CI should enforce the architecture invariant test alongside existing checks.
